import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { datePicker } from '@ui-sdk/core/date-picker';
import { calendar } from '@ui-sdk/core/calendar';
import { input as createInput } from '@ui-sdk/core/input';
import { toISODate } from '@ui-sdk/core/date';
import { withSource } from '@ui-sdk/web/observe';

const source = await readFile(
    new URL('../src/docs-agent-datepicker.js', import.meta.url),
    'utf8'
);
const setup = await readFile(
    new URL('../assets/agentic/datepicker/setup.js', import.meta.url),
    'utf8'
);
const stripImports = (code) =>
    code.replace(/^import .*;\n/gm, '').replace(/export function/g, 'function');
const flush = () => new Promise((resolve) => setImmediate(resolve));

class Element extends EventTarget {
    constructor(attrs = {}) {
        super();
        this.attrs = attrs;
        this.children = [];
        this.isConnected = true;
        this.value = '';
    }
    getAttribute(name) {
        return this.attrs[name] ?? null;
    }
    setAttribute(name, value) {
        this.attrs[name] = value;
    }
    hasAttribute(name) {
        return name in this.attrs;
    }
    contains(node) {
        return (
            this === node || this.children.some((child) => child.contains(node))
        );
    }
    getClientRects() {
        return [1];
    }
}

// The calendar/date-picker state, validation and change sources are the actual
// installed SDK. DOM positioning, input rendering and agent transport are stubs.
function fixture({
    inline = false,
    range = false,
    time = false,
    actions = false,
    autohide = false,
    interrupt,
    failure,
    userFocus = false,
    min,
    max,
    initialOpen = false,
} = {}) {
    const controller = new AbortController();
    const calls = [],
        highlights = [],
        changes = [];
    const label = 'Example dates';
    const root = new Element({
        'aria-label': label,
        'close-on-select': autohide ? 'true' : 'false',
        ...(range ? { mode: 'range' } : {}),
    });
    root.localName = time
        ? 'ui-input'
        : inline
        ? 'ui-calendar'
        : 'ui-date-picker';
    const fields = Array.from(
        { length: range ? 2 : 1 },
        () => new Element({ 'aria-label': label })
    );
    root.children.push(...fields);
    const content = new Element();
    const originalFocus = new Element(),
        chosenFocus = new Element(),
        body = new Element();
    const document = { body, activeElement: originalFocus };
    [originalFocus, chosenFocus, ...fields].forEach((el) => {
        el.focus = () => {
            document.activeElement = el;
        };
        el.blur = () => {
            document.activeElement = body;
        };
    });
    const initialValue = time
        ? '00:00'
        : range
        ? ['2024-06-07', '2024-06-08']
        : '2024-06-07';
    const primitive = time ? createInput : inline ? calendar : datePicker;
    const instance = primitive({
        defaultValue: initialValue,
        defaultMonth: '2024-06',
        mode: range ? 'range' : 'single',
        min,
        max,
        fixedWeeks: true,
        onValueChange: (value, { source }) => {
            changes.push({ value, source });
        },
    });
    root.api = instance.api;
    const renderFields = () => {
        const value = instance.api.getValue();
        fields.forEach((field, index) => {
            field.value = (Array.isArray(value) ? value[index] : value) || '';
        });
    };
    renderFields();
    instance.subscribe(renderFields);
    const next = new Element(),
        previous = new Element(),
        trigger = new Element(),
        clear = new Element();
    const today = new Element();
    today.querySelector = () => new Element();
    root.children.push(trigger);
    content.children.push(next, previous, clear);
    Object.defineProperty(next, 'disabled', {
        get: () => Boolean(max && instance.api.getMonth() === max.slice(0, 7)),
    });
    const days = () =>
        Array.from({ length: 28 }, (_, index) => {
            const date = `${instance.api.getMonth()}-${String(
                index + 1
            ).padStart(2, '0')}`;
            const day = new Element({
                'data-value': date,
                ...((min && date < min) || (max && date > max)
                    ? { 'data-disabled': '' }
                    : {}),
            });
            content.children.push(day);
            day.blur = () => {
                document.activeElement = body;
            };
            return day;
        });
    root.querySelector = (selector) =>
        selector === 'input'
            ? fields[0]
            : selector.includes('trigger')
            ? trigger
            : null;
    root.querySelectorAll = () => fields;
    document.querySelectorAll = () => days();
    document.querySelector = (selector) => {
        if (selector === 'ui-date-picker-content') return content;
        if (selector.includes('ui-calendar-next')) return next;
        if (selector.includes('ui-calendar-previous')) return previous;
        if (selector.includes('ui-date-picker-clear')) return clear;
        if (selector === '[data-today-preset]') return actions ? today : null;
        const date = selector.match(/data-value="([^"]+)"/)?.[1];
        return date
            ? days().find((day) => day.getAttribute('data-value') === date)
            : null;
    };
    let destroyed = false;
    const context = vm.createContext({
        Event,
        Date,
        queueMicrotask,
        toISODate,
        setTimeout: (callback) => setTimeout(callback, 1),
        clearTimeout,
        connectDatepickerExamples() {},
        createAgent: () => ({
            snapshot: async () => [
                {
                    component: root.localName.slice(3),
                    label,
                    ref: 'dates',
                    actions: time
                        ? ['setValue']
                        : [
                              'setValue',
                              'setMonth',
                              'previous',
                              'next',
                              ...(!inline ? ['setOpen', 'clear'] : []),
                          ],
                },
            ],
            act: async ({ steps: [step] }) => {
                assert.equal(
                    controller.signal.aborted,
                    false,
                    'no actions after cancellation'
                );
                assert.equal(step.ref, 'dates');
                if (interrupt === step.action) {
                    controller.abort();
                    if (userFocus) document.activeElement = chosenFocus;
                }
                await Promise.resolve();
                withSource('agent', () => root.api[step.action](...step.args));
                if (step.action === 'setOpen' && step.args[0] && !userFocus)
                    document.activeElement = days()[0];
                calls.push({
                    action: step.action,
                    args: structuredClone(step.args),
                    value: structuredClone(root.api.getValue()),
                    fields: fields.map((field) => field.value),
                    open: root.api.isOpen?.(),
                });
                return failure === step.action
                    ? { ok: false, error: { message: 'Action failed' } }
                    : { ok: true };
            },
        }),
        createHighlighter: () => ({
            select: (target, options) => {
                assert.ok(target);
                highlights.push({ target, ...options });
            },
            clear() {},
            destroy() {
                destroyed = true;
            },
        }),
    });
    vm.runInContext(stripImports(source), context);
    const run = context.createDatepickerSimulation({
        querySelector: () => root,
        ownerDocument: document,
    });
    if (!inline && !time) root.api.setOpen(initialOpen);
    return {
        controller,
        instance,
        calls,
        changes,
        highlights,
        document,
        originalFocus,
        chosenFocus,
        fields,
        run: () => run(controller.signal),
        assertRestored() {
            assert.deepEqual(root.api.getValue(), initialValue);
            if (!time) assert.equal(root.api.getMonth(), '2024-06');
            if (!time && !inline) assert.equal(root.api.isOpen(), initialOpen);
            assert.equal(
                document.activeElement,
                userFocus ? chosenFocus : originalFocus
            );
            assert.ok(destroyed);
            instance.destroy();
        },
    };
}

for (const options of [
    {},
    { inline: true },
    { range: true },
    { autohide: true },
    { actions: true },
    { min: '2024-06-04', max: '2024-06-20' },
    { initialOpen: true },
]) {
    test(`select dates and restore the picker: ${JSON.stringify(
        options
    )}`, async () => {
        const view = fixture(options);
        await view.run();
        await flush();
        const selections = view.calls.filter(
            (call) => call.action === 'setValue'
        );
        assert.ok(selections.length > 0);
        for (const selection of selections) {
            assert.deepEqual(selection.value, selection.args[0]);
            assert.deepEqual(
                selection.fields,
                Array.isArray(selection.value)
                    ? selection.value
                    : [selection.value]
            );
        }
        if (options.range) {
            assert.equal(selections.length, 2);
            assert.equal(selections[0].value[0], selections[0].value[1]);
            assert.ok(selections[1].value[1] > selections[1].value[0]);
        }
        if (options.autohide)
            assert.ok(
                view.calls.some(
                    (call) => call.action === 'setOpen' && !call.open
                )
            );
        if (options.actions)
            assert.ok(
                view.calls.some(
                    (call) => call.action === 'clear' && call.value === null
                )
            );
        assert.ok(
            view.changes.some(
                (change) => change.source === 'agent' && change.value !== null
            )
        );
        assert.ok(
            view.highlights.some(
                (item) =>
                    item.target.hasAttribute('data-value') &&
                    item.cursorPlacement === 'bottom-right'
            )
        );
        view.assertRestored();
    });
}

test('the time example selects a valid time and restores the original value', async () => {
    const view = fixture({ time: true });
    await view.run();
    await flush();
    assert.equal(view.calls[0].value, '10:30');
    view.assertRestored();
});

for (const options of [
    { interrupt: 'setValue' },
    { failure: 'setValue' },
    { interrupt: 'setOpen', userFocus: true },
    { interrupt: 'next', range: true },
]) {
    test(`restoration survives cancellation and late actions: ${JSON.stringify(
        options
    )}`, async () => {
        const view = fixture(options);
        if (options.failure) await assert.rejects(view.run(), /Action failed/);
        else await view.run();
        await flush();
        view.assertRestored();
    });
}

test('a pre-aborted preview does not perform any actions', async () => {
    const view = fixture();
    view.controller.abort();
    await view.run();
    assert.equal(view.calls.length, 0);
    view.instance.destroy();
});

test('real SDK rejects invalid dates and dates outside the bounds', () => {
    for (const mode of ['single', 'range']) {
        const instance = datePicker({
            mode,
            min: '2024-06-04',
            max: '2024-06-20',
        });
        for (const value of mode === 'range'
            ? [
                  ['2024-06-03', '2024-06-10'],
                  ['2024-06-10', '2024-06-21'],
              ]
            : ['2024-02-31', '2024-06-03', '2024-06-21']) {
            assert.equal(instance.api.setValue(value), false);
            assert.equal(instance.api.getValue(), null);
        }
        instance.destroy();
    }
});

test('custom format updates the field and its input draft without replacing invalid text', async () => {
    const field = new Element();
    const picker = new Element();
    let value = '2024-06-10';
    let drafts = 0;
    picker.api = { getValue: () => value };
    picker.querySelector = () => field;
    field.addEventListener('input', () => drafts++);
    const root = {
        querySelectorAll: (selector) =>
            selector.includes('date-format') ? [picker] : [],
    };
    const context = vm.createContext({
        Event,
        queueMicrotask,
        Date,
        toISODate,
    });
    vm.runInContext(stripImports(setup), context);
    const destroy = context.connectDatepickerExamples(root);
    await flush();
    assert.equal(field.value, '06-10-2024');
    assert.equal(drafts, 1);
    field.value = 'not a date';
    field.setAttribute('aria-invalid', 'true');
    picker.dispatchEvent(new Event('valuechange'));
    await flush();
    assert.equal(field.value, 'not a date');
    delete field.attrs['aria-invalid'];
    value = '2024-06-12';
    picker.dispatchEvent(new Event('valuechange'));
    await flush();
    assert.equal(field.value, '06-12-2024');
    value = '2024-06-13';
    picker.dispatchEvent(new Event('valuechange'));
    destroy();
    await flush();
    assert.equal(field.value, '06-12-2024');
});
