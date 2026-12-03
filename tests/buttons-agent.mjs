import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-agent-buttons.js', import.meta.url),
    'utf8'
);
const directory = new URL('../assets/agentic/buttons/', import.meta.url);
const variants = new Map();
for (const file of await readdir(directory)) {
    const markup = await readFile(new URL(file, directory), 'utf8');
    variants.set(
        file,
        [...markup.matchAll(/<ui-button\b([^>]*)>\s*<button\b([^>]*)>/g)].map(
            ([, host, native]) => ({
                label: /aria-label="([^"]+)"/.exec(native)?.[1],
                disabled: /\bdisabled\b/.test(host),
            })
        )
    );
}

function fixture(buttons, hooks = {}) {
    const controller = new AbortController();
    const calls = [];
    const selected = [];
    const document = { body: {}, activeElement: null };
    let activeSelection = null;
    let destroyed = false;
    let reads = 0;
    const element = (label) => ({
        label,
        isConnected: true,
        getAttribute: () => label,
        getClientRects: () => [{}],
        focus: ({ preventScroll }) => {
            assert.equal(preventScroll, true);
            document.activeElement = elementByLabel.get(label);
        },
        blur: () => {
            document.activeElement = document.body;
        },
    });
    const elementByLabel = new Map();
    const previousFocus = element('Previous focus');
    const userFocus = element('User focus');
    elementByLabel.set(previousFocus.label, previousFocus);
    elementByLabel.set(userFocus.label, userFocus);
    document.activeElement = previousFocus;
    const entries = buttons.map((button, index) => ({
        component: 'button',
        ref: `c${index}`,
        actions: button.disabled ? [] : ['press'],
        ...button,
    }));
    const targets = buttons.map(({ label }) => {
        const target = element(label);
        elementByLabel.set(label, target);
        return target;
    });
    const state = { controller, entries, targets, calls, document, userFocus };
    const context = vm.createContext({
        setTimeout: (callback) => setTimeout(callback, 0),
        clearTimeout,
        createHighlighter: () => ({
            select(target, options) {
                activeSelection = target;
                selected.push({ target, options });
                hooks.select?.(state);
            },
            clear() {
                activeSelection = null;
            },
            destroy() {
                destroyed = true;
            },
        }),
        createAgent: () => ({
            snapshot: async () => {
                reads++;
                hooks.snapshot?.(state, reads);
                return entries;
            },
            act: async ({ steps }, { signal }) => {
                assert.equal(signal, controller.signal);
                assert.equal(
                    signal.aborted,
                    false,
                    'No presses after cancellation'
                );
                const step = steps[0];
                const entry = entries.find((item) => item.ref === step.ref);
                assert.equal(entry.disabled || entry.pending || false, false);
                assert.equal(step.action, 'press');
                calls.push(entry.label);
                await hooks.act?.(state);
                return hooks.failure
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
            selector === 'ui-menu, ui-tooltip'
                ? []
                : targets.map((target) => ({
                      querySelector: () => target,
                      matches: () => false,
                      closest: () => null,
                  })),
    });
    return {
        ...state,
        selected,
        previousFocus,
        run: () => simulate(controller.signal),
        assertClean() {
            assert.equal(activeSelection, null);
            assert.equal(destroyed, true);
        },
    };
}

test('all 17 examples expose distinct names and only press enabled controls', async () => {
    assert.equal(variants.size, 17);
    let buttons = 0;
    let disabled = 0;
    for (const [file, entries] of variants) {
        assert.ok(entries.length, file);
        assert.ok(
            entries.every((item) => item.label),
            file
        );
        assert.equal(
            new Set(entries.map((item) => item.label)).size,
            entries.length,
            file
        );
        buttons += entries.length;
        disabled += entries.filter((entry) => entry.disabled).length;
        const preview = fixture(entries);
        await preview.run();
        assert.deepEqual(
            preview.calls,
            entries.filter((item) => !item.disabled).map((item) => item.label),
            file
        );
        assert.equal(preview.selected.length, entries.length, file);
        assert.ok(
            preview.selected.every(
                (item) => item.options.cursorPlacement === 'bottom-right'
            )
        );
        assert.equal(preview.document.activeElement, preview.previousFocus);
        preview.assertClean();
    }
    assert.equal(buttons, 92);
    assert.equal(disabled, 3, 'Loading and disabled controls stay unavailable');
});

test('pending buttons are read without being pressed', async () => {
    const preview = fixture([
        { label: 'Save', pending: true },
        { label: 'Cancel' },
    ]);
    await preview.run();
    assert.deepEqual(preview.calls, ['Cancel']);
    assert.equal(preview.selected.length, 2);
    preview.assertClean();
});

test('availability is refreshed after highlighting, before pressing', async () => {
    const preview = fixture([{ label: 'Save' }], {
        snapshot({ entries }, count) {
            if (count === 2) entries[0].disabled = true;
        },
    });
    await preview.run();
    assert.deepEqual(preview.calls, []);
    preview.assertClean();
});

test('cancellation before loading, during reading, highlighting, or an action stops the sequence', async () => {
    for (const stage of ['before', 'snapshot', 'select', 'act']) {
        const preview = fixture([{ label: 'Save' }, { label: 'Cancel' }], {
            [stage]: ({ controller }) => controller.abort(),
        });
        if (stage === 'before') preview.controller.abort();
        await preview.run();
        assert.deepEqual(preview.calls, stage === 'act' ? ['Save'] : []);
        assert.equal(preview.document.activeElement, preview.previousFocus);
        preview.assertClean();
    }
});

test('a failed action restores focus and removes the selection', async () => {
    const preview = fixture([{ label: 'Save' }, { label: 'Cancel' }], {
        failure: true,
    });
    await assert.rejects(preview.run(), /Action failed/);
    assert.deepEqual(preview.calls, ['Save']);
    assert.equal(preview.document.activeElement, preview.previousFocus);
    preview.assertClean();
});

test('stopping the preview does not take focus back from the user', async () => {
    const preview = fixture([{ label: 'Save' }, { label: 'Cancel' }], {
        act({ controller, document, userFocus }) {
            document.activeElement = userFocus;
            controller.abort();
        },
    });
    await preview.run();
    assert.equal(preview.document.activeElement, preview.userFocus);
    preview.assertClean();
});

test('button examples use their own simulation and badge links keep the badge simulation', async () => {
    const runtime = await readFile(
        new URL('../src/docs-ui-sdk.js', import.meta.url),
        'utf8'
    );
    for (const component of ['buttons', 'button-group', 'badge']) {
        const window = {};
        const wrapper = {
            dataset: { agenticComponent: component },
            querySelector: (selector) => selector.includes('ui-button'),
        };
        const context = vm.createContext({
            window,
            document: { getElementById: () => wrapper },
            createButtonSimulation: () => 'buttons',
            createBadgeSimulation: () => 'badge',
        });
        vm.runInContext(
            runtime.replace(/^(?:import|export) .*;\n/gm, ''),
            context
        );
        assert.equal(
            window.simulateAgent,
            component === 'button-group' ? 'buttons' : component
        );
    }
});
