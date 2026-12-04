import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-agent-buttons.js', import.meta.url),
    'utf8'
);

function fixture({ interrupt, failure, userFocus = false } = {}) {
    const controller = new AbortController();
    const calls = [];
    const selected = [];
    const document = { body: {}, activeElement: null };
    let selection = null;
    let destroyed = false;
    const element = (label, attrs = {}) => {
        const target = {
            textContent: label,
            isConnected: true,
            getAttribute: (name) =>
                name === 'aria-label' ? label : attrs[name] ?? null,
            hasAttribute: (name) => name in attrs,
            getClientRects: () => [{}],
            focus: () => {
                document.activeElement = target;
            },
            blur: () => {
                document.activeElement = document.body;
            },
        };
        return target;
    };
    const previousFocus = element('Previous focus');
    const otherFocus = element('User focus');
    document.activeElement = previousFocus;
    const entries = [];
    const popups = [];
    const popup = (label, kind, initial) => {
        let open = initial;
        const entry = {
            label,
            ref: label,
            component: kind,
            actions: kind === 'menu' ? ['setOpen', 'press'] : ['setOpen'],
        };
        entries.push(entry);
        const node = {
            ...element(label),
            kind,
            api: {
                isOpen: () => open,
                setOpen: (value) => {
                    open = value;
                },
            },
        };
        popups.push(node);
        return node;
    };
    const tooltip = popup('Align left hint', 'tooltip', true);
    const controls = [];
    for (const [label, disabled, hint] of [
        ['456k downloads', true],
        ['Download', false],
        ['Align left', false, tooltip],
        ['Profile link', false],
    ]) {
        const target = element(label);
        entries.push({
            label,
            ref: label,
            component: 'button',
            disabled,
            actions: disabled ? [] : ['press'],
        });
        controls.push({
            querySelector: () => target,
            matches: () => false,
            closest: () => hint,
        });
    }
    const menu = popup('File options', 'menu', true);
    const trigger = element('File options');
    const items = [
        element('Unavailable command', { value: 'unavailable', disabled: '' }),
        element('Save as PDF', { value: 'save-as-pdf' }),
        element('Save as doc', { value: 'save-as-doc' }),
    ];
    items.forEach((item) => {
        item.getClientRects = () => (menu.api.isOpen() ? [{}] : []);
    });
    Object.assign(menu, {
        querySelector: () => trigger,
        querySelectorAll: () => items,
        matches: (selector) => selector === 'ui-menu',
    });
    controls.push(menu);
    const initial = popups.map((popup) => popup.api.isOpen());
    const context = vm.createContext({
        setTimeout: (callback) => setTimeout(callback, 0),
        clearTimeout,
        createHighlighter: () => ({
            select(target, options) {
                selection = target;
                selected.push({ label: target.textContent, options });
            },
            clear() {
                selection = null;
            },
            destroy() {
                destroyed = true;
            },
        }),
        createAgent: () => ({
            snapshot: async () => entries,
            act: async ({ steps }, { signal }) => {
                assert.equal(signal, controller.signal);
                assert.equal(
                    signal.aborted,
                    false,
                    'No actions after cancellation'
                );
                const step = steps[0];
                const entry = entries.find((item) => item.ref === step.ref);
                assert.ok(entry.actions.includes(step.action));
                calls.push(step);
                const key = `${entry.component}:${step.action}`;
                if (interrupt === key) {
                    if (userFocus) document.activeElement = otherFocus;
                    controller.abort();
                }
                // Reproduce an SDK action that commits after cancellation.
                await Promise.resolve();
                const target = popups.find(
                    (item) => item.getAttribute('aria-label') === step.ref
                );
                if (step.action === 'setOpen') {
                    target.api.setOpen(step.args[0]);
                    if (target === menu && step.args[0] && !userFocus)
                        items[1].focus();
                } else if (target === menu) {
                    assert.equal(menu.api.isOpen(), true);
                    assert.equal(
                        step.args[0],
                        'save-as-pdf',
                        'Select the first enabled command'
                    );
                    menu.api.setOpen(false);
                    if (!userFocus) trigger.focus();
                }
                return failure === key
                    ? { ok: false, error: { message: 'Action failed' } }
                    : { ok: true };
            },
        }),
    });
    const createSimulation = vm.runInContext(
        source
            .replace(/^import .*;\n/gm, '')
            .replace('export function ', 'function ') +
            '\ncreateButtonSimulation;',
        context
    );
    const simulate = createSimulation({
        ownerDocument: document,
        querySelectorAll: (selector) =>
            selector === 'ui-menu, ui-tooltip' ? popups : controls,
    });
    return {
        controller,
        calls,
        selected,
        document,
        previousFocus,
        otherFocus,
        run: () => simulate(controller.signal),
        assertRestored() {
            assert.deepEqual(
                popups.map((popup) => popup.api.isOpen()),
                initial
            );
            assert.equal(selection, null);
            assert.equal(destroyed, true);
            assert.equal(
                document.activeElement,
                userFocus ? otherFocus : previousFocus
            );
        },
    };
}

test('button groups press enabled controls, show tooltips, choose commands, and restore state', async () => {
    const preview = fixture();
    await preview.run();
    assert.equal(
        preview.calls.find((step) => step.ref === 'File options')?.args[0],
        true,
        'Open the menu before interacting'
    );
    assert.deepEqual(
        preview.calls
            .filter((step) => step.action === 'press')
            .map((step) => step.ref),
        ['Download', 'Align left', 'Profile link', 'File options']
    );
    assert.ok(
        preview.calls.some(
            (step) => step.ref === 'Align left hint' && step.args[0] === true
        )
    );
    assert.ok(
        preview.calls.some(
            (step) => step.ref === 'Align left hint' && step.args[0] === false
        )
    );
    assert.ok(preview.selected.some((item) => item.label === '456k downloads'));
    assert.ok(
        preview.selected.every(
            (item) => item.options.cursorPlacement === 'bottom-right'
        )
    );
    preview.assertRestored();
    await preview.run();
    preview.assertRestored();
});

test('cancellation restores popup changes that settle after the abort callback', async () => {
    for (const interrupt of [
        'tooltip:setOpen',
        'button:press',
        'menu:setOpen',
        'menu:press',
    ]) {
        const preview = fixture({ interrupt });
        await preview.run();
        assert.equal(preview.controller.signal.aborted, true);
        preview.assertRestored();
    }
});

test('failed tooltip and menu actions restore the original state', async () => {
    for (const failure of ['tooltip:setOpen', 'menu:setOpen', 'menu:press']) {
        const preview = fixture({ failure });
        await assert.rejects(preview.run(), /Action failed/);
        preview.assertRestored();
    }
});

test('cancellation keeps focus when the user has moved to another control', async () => {
    const preview = fixture({ interrupt: 'menu:setOpen', userFocus: true });
    await preview.run();
    preview.assertRestored();
});

test('an already stopped preview leaves all controls untouched', async () => {
    const preview = fixture();
    preview.controller.abort();
    await preview.run();
    assert.deepEqual(preview.calls, []);
    assert.deepEqual(preview.selected, []);
    preview.assertRestored();
});
