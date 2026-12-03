import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const copyCode = await readFile(
    new URL('../assets/agentic/clipboard/copy.js', import.meta.url),
    'utf8'
);
const simulationCode = await readFile(
    new URL('../src/docs-agent-clipboard.js', import.meta.url),
    'utf8'
);
const deferred = () => {
    let resolve, reject;
    const promise = new Promise((done, fail) => {
        resolve = done;
        reject = fail;
    });
    return { promise, resolve, reject };
};

function fixture({
    mode = 'value',
    modal = false,
    initialOpen = true,
    interrupt,
    failure,
    userFocus = false,
} = {}) {
    const abort = new AbortController();
    const writes = [];
    const calls = [];
    const highlights = [];
    const timers = new Map();
    let time = 100;
    let writer = () => Promise.resolve();
    let document;
    let dialog;
    class Node extends EventTarget {
        constructor(tag, attrs = {}) {
            super();
            this.localName = tag;
            this.attrs = attrs;
            this.children = [];
            this.ownerDocument = document;
            this.isConnected = true;
            this.dataset = Object.fromEntries(
                Object.entries(attrs)
                    .filter(([key]) => key.startsWith('data-'))
                    .map(([key, value]) => [
                        key
                            .slice(5)
                            .replace(/-([a-z])/g, (_, c) => c.toUpperCase()),
                        value,
                    ])
            );
            this.value = attrs.value;
            this.textContent = '';
            const classes = new Set((attrs.class || '').split(' '));
            this.classList = {
                toggle: (name, enabled) =>
                    enabled ? classes.add(name) : classes.delete(name),
                contains: (name) => classes.has(name),
            };
        }
        append(...children) {
            children.forEach((child) => (child.parentElement = this));
            this.children.push(...children);
            return this;
        }
        getAttribute(name) {
            return this.attrs[name] ?? null;
        }
        setAttribute(name, value) {
            this.attrs[name] = value;
        }
        removeAttribute(name) {
            delete this.attrs[name];
        }
        matches(selector) {
            return selector.split(',').some((part) => {
                part = part.trim();
                if (part.includes(' ')) {
                    const [parent, child] = part.split(' ');
                    return (
                        this.matches(child) &&
                        Boolean(this.parentElement?.closest(parent))
                    );
                }
                const [, tag, attribute] =
                    part.match(/^([^\[]*)?(?:\[([^\]]+)\])?$/) || [];
                return (
                    (!tag || tag === this.localName) &&
                    (!attribute || attribute in this.attrs)
                );
            });
        }
        closest(selector) {
            return this.matches(selector)
                ? this
                : this.parentElement?.closest(selector);
        }
        querySelectorAll(selector) {
            return this.children.flatMap((child) => [
                ...(child.matches(selector) ? [child] : []),
                ...child.querySelectorAll(selector),
            ]);
        }
        querySelector(selector) {
            return this.querySelectorAll(selector)[0];
        }
        getClientRects() {
            return this.closest('ui-dialog-content') && !dialog.api.isOpen()
                ? []
                : [1];
        }
        focus() {
            document.activeElement = this;
        }
        blur() {
            document.activeElement = document.body;
        }
    }
    document = new Node('document');
    document.ownerDocument = null;
    document.body = new Node('body');
    document.append(document.body);
    document.getElementById = (id) =>
        document.querySelectorAll('[id]').find((node) => node.attrs.id === id);
    document.defaultView = {
        navigator: {
            clipboard: {
                writeText: (value) => {
                    writes.push(value);
                    return writer(value);
                },
            },
        },
    };
    const originalFocus = new Node('button', {
        'aria-label': 'Previous focus',
    });
    const userChosenFocus = new Node('button', {
        'aria-label': 'User chosen focus',
    });
    document.body.append(originalFocus, userChosenFocus);
    document.activeElement = originalFocus;
    const wrapper = new Node('div');
    document.body.append(wrapper);
    const source = new Node(mode === 'value' ? 'input' : 'flowbite-clipboard', {
        id: 'copy-source',
        'aria-label': 'Copy source',
        value: 'npm install flowbite',
    });
    source.textContent =
        mode === 'code'
            ? 'const value = "<div>&amp;</div>";\n\n  render(value);\n'
            : 'Bonnie Green\n  name@example.com\n  +12 345 67890';
    const button = new Node('button', { 'aria-label': 'Copy source text' });
    const status = new Node('span', { 'data-clipboard-status': '' });
    const control = new Node('ui-button', {
        'data-clipboard-target': 'copy-source',
        'data-clipboard-mode': mode,
    }).append(button, status);
    let tooltipOpen = false;
    const tooltip = new Node('ui-tooltip').append(control);
    tooltip.api = {
        isOpen: () => tooltipOpen,
        setOpen: (open) => (tooltipOpen = open),
    };
    // Feedback sits outside the trigger, as it does after a tooltip portal move.
    const feedback = ['default', 'success', 'error'].map(
        (state) =>
            new Node('span', {
                'data-clipboard-owner': 'copy-source',
                'data-clipboard-state': state,
                class: state === 'default' ? '' : 'invisible',
            })
    );
    document.body.append(...feedback);
    let open = initialOpen;
    const trigger = new Node('button', { 'aria-label': 'Share course' });
    const close = new Node('button', { 'aria-label': 'Close share dialog' });
    if (modal) {
        dialog = new Node('ui-dialog', { 'aria-label': 'Share course' }).append(
            new Node('ui-dialog-trigger').append(trigger)
        );
        dialog.api = {
            isOpen: () => open,
            setOpen: (next) => {
                const changed = open !== next;
                open = next;
                if (changed)
                    queueMicrotask(() => (open ? close : trigger).focus());
            },
        };
        wrapper.append(dialog);
        document.body.append(
            new Node('ui-dialog-content').append(
                new Node('ui-dialog-close').append(close),
                source,
                tooltip
            )
        );
    } else wrapper.append(source, tooltip);
    const press = (origin = 'user') => {
        const promises = [];
        const event = new Event('action');
        event.detail = {
            source: origin,
            waitUntil: (promise) => promises.push(promise),
        };
        control.dispatchEvent(event);
        assert.equal(
            promises.length,
            1,
            'copy work must participate in UI SDK pending state'
        );
        return promises[0];
    };
    let destroyed = false;
    const context = vm.createContext({
        queueMicrotask,
        Date: { now: () => time },
        setTimeout: (callback, delay) => {
            if (delay === 2000) {
                const id = {};
                timers.set(id, callback);
                return id;
            }
            return setTimeout(callback, 1);
        },
        clearTimeout: (id) => {
            if (!timers.delete(id)) clearTimeout(id);
        },
        createAgent: () => ({
            snapshot: async () => [
                {
                    component:
                        mode === 'value' ? 'input' : 'flowbite-clipboard',
                    label: 'Copy source',
                    ref: 'source',
                    actions: [],
                },
                {
                    component: 'button',
                    label: 'Copy source text',
                    ref: 'copy',
                    actions: ['press'],
                },
                ...(modal
                    ? [
                          {
                              component: 'dialog',
                              label: 'Share course',
                              ref: 'dialog',
                              actions: ['setOpen'],
                          },
                      ]
                    : []),
            ],
            act: async ({ steps: [step] }) => {
                assert.equal(
                    abort.signal.aborted,
                    false,
                    'no actions after cancellation'
                );
                calls.push(step.action);
                if (step.action === interrupt) {
                    if (userFocus) userChosenFocus.focus();
                    abort.abort();
                }
                await Promise.resolve();
                if (step.action === 'press') await press('agent');
                else dialog.api.setOpen(step.args[0]);
                return step.action === failure
                    ? { ok: false, error: { message: 'Action failed' } }
                    : { ok: true };
            },
        }),
        createHighlighter: () => ({
            select: (target, options) => {
                assert.ok(target);
                highlights.push({ target, placement: options.cursorPlacement });
            },
            clear() {},
            destroy() {
                destroyed = true;
            },
        }),
    });
    vm.runInContext(
        copyCode.replaceAll('export function', 'function'),
        context
    );
    vm.runInContext(
        simulationCode
            .replace(/^import .*;\n/gm, '')
            .replace('export function', 'function'),
        context
    );
    let managers;
    return {
        document,
        source,
        control,
        status,
        feedback,
        tooltip,
        button,
        writes,
        calls,
        highlights,
        timers,
        abort,
        setWriter: (next) => (writer = next),
        connect: (options) =>
            (managers = context.connectClipboards(document, options)),
        press,
        read: () => context.readClipboardValue(control),
        visible: () =>
            feedback
                .filter((node) => !node.classList.contains('invisible'))
                .map((node) => node.dataset.clipboardState),
        expire: () => {
            time += 2000;
            const pending = Array.from(timers.values());
            timers.clear();
            pending.forEach((callback) => callback());
        },
        run: () => context.createClipboardSimulation(wrapper)(abort.signal),
        async assertRestored() {
            await Promise.resolve();
            await Promise.resolve();
            assert.equal(status.textContent, '');
            assert.deepEqual(this.visible(), ['default']);
            assert.equal(tooltip.api.isOpen(), false);
            if (modal) assert.equal(dialog.api.isOpen(), initialOpen);
            assert.equal(
                document.activeElement,
                userFocus ? userChosenFocus : originalFocus
            );
            assert.equal(timers.size, 0);
            if (highlights.length) assert.ok(destroyed);
            managers?.forEach((item) => item.destroy());
        },
    };
}

for (const mode of ['value', 'code', 'text']) {
    test(`copy ${mode} reads the current source with the correct whitespace`, async () => {
        const view = fixture({ mode });
        view.connect();
        if (mode === 'value') view.source.value = 'updated value';
        const expected =
            mode === 'value'
                ? 'updated value'
                : mode === 'code'
                ? view.source.textContent
                : 'Bonnie Green name@example.com +12 345 67890';
        assert.equal(view.read(), expected);
        await view.press();
        assert.deepEqual(view.writes, [expected]);
        assert.deepEqual(view.visible(), ['success']);
        assert.equal(view.tooltip.api.isOpen(), true);
        view.expire();
        await view.assertRestored();
    });
}

test('success waits for the Clipboard API promise and feedback works outside its trigger', async () => {
    const view = fixture();
    const pending = deferred();
    view.setWriter(() => pending.promise);
    view.connect();
    const copying = view.press();
    assert.deepEqual(view.visible(), ['default']);
    assert.equal(view.status.textContent, '');
    pending.resolve();
    await copying;
    assert.deepEqual(view.visible(), ['success']);
    view.expire();
    await view.assertRestored();
});

test('denied clipboard access reports failure without exposing the source value', async () => {
    const view = fixture();
    view.setWriter(() => Promise.reject(new Error('private clipboard value')));
    view.connect();
    await assert.rejects(view.press(), {
        message: 'Unable to copy. Try again.',
    });
    assert.deepEqual(view.visible(), ['error']);
    assert.match(view.status.textContent, /Unable to copy/);
    view.expire();
    await view.assertRestored();
});

test('missing sources and unsupported Clipboard APIs show an error', async () => {
    for (const missing of ['source', 'api']) {
        const view = fixture();
        view.connect();
        if (missing === 'source') view.source.attrs.id = 'absent';
        else view.document.defaultView.navigator.clipboard = undefined;
        await assert.rejects(view.press(), /Unable to copy/);
        assert.deepEqual(view.visible(), ['error']);
        assert.deepEqual(view.writes, []);
        view.expire();
        await view.assertRestored();
    }
});

test('restoring feedback invalidates a late successful copy', async () => {
    const view = fixture();
    const pending = deferred();
    view.setWriter(() => pending.promise);
    const [manager] = view.connect();
    const initial = manager.snapshot();
    const copying = view.press();
    manager.restore(initial);
    pending.resolve();
    await copying;
    await view.assertRestored();
});

test('restoring feedback preserves a pre-existing success state and its expiry', async () => {
    const view = fixture();
    const [manager] = view.connect();
    await view.press();
    const saved = manager.snapshot();
    manager.restore();
    assert.deepEqual(view.visible(), ['default']);
    manager.restore(saved);
    assert.deepEqual(view.visible(), ['success']);
    view.expire();
    manager.restore(saved);
    await view.assertRestored();
});

for (const modal of [false, true]) {
    test(`agent preview ${
        modal ? 'inside a portal' : 'inline'
    } simulates copying without changing the clipboard`, async () => {
        const view = fixture({ modal });
        await view.run();
        assert.ok(view.calls.includes('press'));
        assert.deepEqual(view.writes, []);
        assert.ok(
            view.highlights.some(
                (item) =>
                    item.target === view.source && item.placement === 'top-left'
            )
        );
        assert.ok(
            view.highlights.some(
                (item) =>
                    item.target === view.button &&
                    item.placement === 'bottom-right'
            )
        );
        await view.assertRestored();
        await view.press('user');
        assert.deepEqual(view.writes, ['npm install flowbite']);
        view.expire();
    });
}

test('agent opens a closed dialog and restores it closed', async () => {
    const view = fixture({ modal: true, initialOpen: false });
    await view.run();
    assert.deepEqual(view.calls, ['setOpen', 'press', 'setOpen']);
    await view.assertRestored();
});

test('aborted and failed actions restore feedback, popups, and focus even after a late mutation', async () => {
    for (const action of ['press', 'setOpen']) {
        const stopped = fixture({ modal: true, interrupt: action });
        await stopped.run();
        assert.ok(stopped.abort.signal.aborted);
        await stopped.assertRestored();
        const failed = fixture({ modal: true, failure: action });
        await assert.rejects(failed.run(), /Action failed/);
        await failed.assertRestored();
    }
});

test('stopping does not steal focus from a different control chosen by the user', async () => {
    const view = fixture({ interrupt: 'press', userFocus: true });
    await view.run();
    await view.assertRestored();
});

test('already aborted previews perform no actions', async () => {
    const view = fixture();
    view.abort.abort();
    await view.run();
    assert.deepEqual(view.calls, []);
    assert.deepEqual(view.writes, []);
    await view.assertRestored();
});
