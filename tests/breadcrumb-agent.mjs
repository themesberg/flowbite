import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-agent-breadcrumb.js', import.meta.url),
    'utf8'
);

const variants = {
    default: { links: ['Home', 'Projects'], menus: [] },
    solid: { links: ['Home', 'Projects'], menus: [] },
    header: { links: ['flowbite.com', 'develop'], menus: ['Branch actions'] },
    dropdown: { links: [], menus: ['Project menu', 'Database menu'] },
    button: { links: ['Home', 'Projects'], menus: ['Website menu'] },
    navigation: {
        links: ['Go back', 'Go forward', 'Home', 'Projects'],
        menus: [],
    },
};
const choices = {
    'Branch actions': ['New branch', 'Rename', 'Delete'],
    'Project menu': ['themesberg.com', 'ui.glass', 'iconscale'],
    'Database menu': ['databaseProd', 'databaseStaging', 'flowbiteProd'],
    'Website menu': ['Themesberg', 'Flowbite AI', 'Flowbite'],
};

function fixture(variant, { abortOn, failure = false } = {}) {
    const config = variants[variant];
    const controller = new AbortController();
    const calls = [];
    const selected = [];
    const entries = [];
    let destroyed = false;
    const element = (label) => ({
        textContent: label,
        getAttribute: () => label,
        getClientRects: () => [{}],
    });
    const buttons = config.links.map((label) => {
        const target = element(label);
        entries.push({
            label,
            ref: label,
            component: 'button',
            actions: ['press'],
        });
        return { querySelector: () => target, matches: () => false };
    });
    const menus = config.menus.map((label, index) => {
        let open = index === 0;
        const target = element(label);
        const items = choices[label].map((choice) => ({
            ...element(choice),
            getClientRects: () => (open ? [{}] : []),
        }));
        entries.push({
            label,
            ref: label,
            component: 'menu',
            actions: ['setOpen', 'press'],
        });
        return {
            ...element(label),
            querySelector: () => target,
            querySelectorAll: () => items,
            matches: () => true,
            api: {
                isOpen: () => open,
                setOpen: (value) => {
                    open = value;
                },
            },
        };
    });
    const root = {
        ...element('Breadcrumb'),
        querySelectorAll: (selector) =>
            selector === 'ui-menu' ? menus : [...buttons, ...menus],
    };
    entries.push({
        label: 'Breadcrumb',
        ref: 'trail',
        component: 'flowbite-breadcrumb',
        text: 'Home / Projects / Flowbite',
        actions: [],
    });
    const readState = () => menus.map((menu) => menu.api.isOpen());
    const initial = readState();
    const context = vm.createContext({
        setTimeout: (callback) => setTimeout(callback, 0),
        clearTimeout,
        createHighlighter: () => ({
            select: (target, options) =>
                selected.push({ label: target.textContent, options }),
            clear() {},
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
                calls.push(step);
                const menu = menus.find(
                    (item) => item.textContent === step.ref
                );
                if (menu) {
                    // Interrupt before a delayed SDK action commits.
                    if (abortOn === step.action) controller.abort();
                    await Promise.resolve();
                    if (step.action === 'setOpen')
                        menu.api.setOpen(step.args[0]);
                    else {
                        assert.ok(
                            menu.api.isOpen(),
                            'Menu is open when selecting an item'
                        );
                        assert.ok(choices[step.ref].includes(step.args[0]));
                        menu.api.setOpen(false);
                    }
                    if (failure)
                        return {
                            ok: false,
                            error: { message: 'Action failed' },
                        };
                }
                return { ok: true };
            },
        }),
    });
    const createSimulation = vm.runInContext(
        source
            .replace(/^import .*;\n/gm, '')
            .replace('export function ', 'function ') +
            '\ncreateBreadcrumbSimulation;',
        context
    );
    const simulate = createSimulation({ querySelectorAll: () => [root] });
    return {
        controller,
        calls,
        selected,
        menus,
        initial,
        readState,
        destroyed: () => destroyed,
        run: () => simulate(controller.signal),
    };
}

test('all six breadcrumbs read the path, press controls, and restore menus', async () => {
    for (const [variant, config] of Object.entries(variants)) {
        const preview = fixture(variant);
        await preview.run();
        assert.equal(preview.selected[0].label, 'Breadcrumb');
        for (const label of config.links) {
            assert.ok(
                preview.calls.some(
                    (step) => step.ref === label && step.action === 'press'
                ),
                label
            );
        }
        for (const label of config.menus) {
            assert.equal(
                preview.calls.find((step) => step.ref === label)?.args[0],
                true,
                'Open the menu before interacting'
            );
            assert.ok(
                preview.calls.some(
                    (step) =>
                        step.ref === label &&
                        step.action === 'setOpen' &&
                        step.args[0]
                )
            );
            assert.ok(
                preview.calls.some(
                    (step) =>
                        step.ref === label &&
                        step.action === 'press' &&
                        step.args[0] === choices[label][1]
                )
            );
        }
        assert.deepEqual(preview.readState(), preview.initial, variant);
        assert.ok(
            preview.selected
                .slice(1)
                .every(
                    (item) => item.options.cursorPlacement === 'bottom-right'
                )
        );
        assert.ok(preview.destroyed());
    }
});

test('cancellation restores menu changes that commit after interruption', async () => {
    for (const abortOn of ['setOpen', 'press']) {
        const preview = fixture('dropdown', { abortOn });
        await preview.run();
        assert.equal(preview.controller.signal.aborted, true);
        assert.equal(preview.calls.at(-1).action, abortOn);
        assert.deepEqual(preview.readState(), preview.initial);
        assert.ok(preview.destroyed());
    }
});

test('failed actions restore menus and remove the highlight', async () => {
    const preview = fixture('dropdown', { failure: true });
    await assert.rejects(preview.run(), /Action failed/);
    assert.deepEqual(preview.readState(), preview.initial);
    assert.ok(preview.destroyed());
});

test('an already canceled preview does not interact with any controls', async () => {
    const preview = fixture('dropdown');
    preview.controller.abort();
    await preview.run();
    assert.deepEqual(preview.calls, []);
    assert.deepEqual(preview.readState(), preview.initial);
    assert.ok(preview.destroyed());
});
