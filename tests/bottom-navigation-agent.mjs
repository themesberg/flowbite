import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { toggle, toggleGroup } from '@ui-sdk/core/toggle';
import { pagination } from '@ui-sdk/core/pagination';
import { withSource } from '@ui-sdk/web/observe';

const navigationSource = await readFile(
    new URL(
        '../assets/agentic/bottom-navigation/navigation.js',
        import.meta.url
    ),
    'utf8'
);
const simulationSource = await readFile(
    new URL('../src/docs-agent-bottom-navigation.js', import.meta.url),
    'utf8'
);

class Element extends EventTarget {
    constructor(label, attrs = {}) {
        super();
        this.attributes = { 'aria-label': label, ...attrs };
        this.api = {};
    }
    getAttribute(name) {
        return this.attributes[name] ?? null;
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    removeAttribute(name) {
        delete this.attributes[name];
    }
    getClientRects() {
        return this.hidden ? [] : [{}];
    }
    closest() {
        return this;
    }
}

function fixture(kind, { abortOn, failure = false } = {}) {
    const controller = new AbortController();
    const calls = [];
    const selected = [];
    const sources = [];
    const natives = [];
    const destinations = [];
    const toggles = [];
    const groups = [];
    const pages = [];
    const popups = [];
    const entries = [];
    const primitives = [];
    const actions = new Map();
    let destroyed = false;
    const addButton = (label, destination = false) => {
        const el = new Element(
            label,
            destination ? { 'data-navigation-target': label.toLowerCase() } : {}
        );
        natives.push(el);
        if (destination) destinations.push(el);
        entries.push({
            label,
            ref: label,
            component: 'button',
            actions: ['press'],
        });
        actions.set(label, () =>
            el.dispatchEvent(new Event('action', { cancelable: true }))
        );
        return el;
    };
    const addToggle = (label, pressed = false) => {
        const button = new Element(label);
        const el = new Element(label);
        const primitive = toggle({
            id: label,
            defaultPressed: pressed,
            onPressedChange: (value, { source }) =>
                sources.push({ label, value, source }),
        });
        primitives.push(primitive);
        el.api = primitive.api;
        el.closest = () => null;
        toggles.push(el);
        natives.push(button);
        entries.push({
            label,
            ref: label,
            component: 'toggle',
            actions: ['setPressed'],
        });
        actions.set(label, (_, args) => primitive.api.setPressed(args[0]));
        return el;
    };
    if (['default', 'bordered', 'application'].includes(kind)) {
        for (const label of ['Home', 'Wallet', 'Settings', 'Profile'])
            addButton(label, true);
        destinations[0].setAttribute('aria-current', 'page');
        if (kind === 'application') addButton('New item');
    } else if (kind === 'card') {
        for (const label of ['Latest', 'Following', 'Favorites'])
            addButton(label, true);
        destinations[0].setAttribute('aria-current', 'page');
    } else if (kind === 'pagination') {
        addToggle('Bookmark', true);
        const el = new Element('Document pages');
        const label = { textContent: '' };
        const primitive = pagination({
            id: 'pages',
            defaultPage: 7,
            pageCount: 34,
            onPageChange: () => el.dispatchEvent(new Event('pagechange')),
        });
        primitives.push(primitive);
        el.api = primitive.api;
        el.querySelector = () => label;
        el.label = label;
        pages.push(el);
        natives.push(new Element('Next page'), new Element('Previous page'));
        entries.push({
            label: 'Document pages',
            ref: 'pages',
            actions: ['next', 'previous'],
        });
        actions.set('pages', (action) => primitive.api[action]());
    } else if (kind === 'button-group') {
        addToggle('Bookmark');
        addButton('Search', true);
        const el = new Element('Feed filter');
        const primitive = toggleGroup({
            id: 'filter',
            defaultValue: ['popular'],
            deselectable: false,
        });
        primitives.push(primitive);
        el.api = primitive.api;
        groups.push(el);
        natives.push(new Element('New'), new Element('Following'));
        entries.push({
            label: 'Feed filter',
            ref: 'filter',
            actions: ['setValue'],
        });
        actions.set('filter', (_, args) => primitive.api.setValue(args[0]));
    } else if (kind === 'meeting') {
        addToggle('Mute microphone');
        addToggle('Hide camera', true);
        const el = new Element('Meeting options');
        let open = false;
        const item = new Element(null, { value: 'show-participants' });
        item.getClientRects = () => (open ? [{}] : []);
        natives.push(new Element('Show options'), item);
        el.api = {
            isOpen: () => open,
            setOpen: (next) => {
                open = next;
            },
        };
        popups.push(el);
        entries.push({
            label: 'Meeting options',
            ref: 'menu',
            actions: ['setOpen', 'press'],
        });
        actions.set('menu', (action, args) => {
            open = action === 'setOpen' ? args[0] : false;
        });
    } else if (kind === 'video') {
        addToggle('Pause video');
        addToggle('Shuffle video', true);
        addButton('Next video');
    }
    const root = new Element(kind);
    root.dataset = { bottomNavigation: kind };
    root.querySelector = () => null;
    root.querySelectorAll = (selector) =>
        ({
            '[data-navigation-target]': destinations,
            'ui-toggle': toggles,
            'ui-toggle-group': groups,
            'ui-pagination': pages,
            'ui-menu, ui-tooltip': popups,
            'button, ui-menu-item': natives,
        }[selector] || []);
    const readState = () =>
        JSON.stringify({
            current: destinations.map((el) => el.getAttribute('aria-current')),
            pressed: toggles.map((el) => el.api.isPressed()),
            values: groups.map((el) => el.api.getValue()),
            pages: pages.map((el) => el.api.getPage()),
            open: popups.map((el) => el.api.isOpen()),
        });
    const initial = readState();
    const context = vm.createContext({
        queueMicrotask,
        setTimeout: (callback) => setTimeout(callback, 0),
        clearTimeout,
        createHighlighter: () => ({
            select: (el) =>
                selected.push(
                    el.getAttribute('aria-label') || el.getAttribute('value')
                ),
            clear() {},
            destroy() {
                destroyed = true;
            },
        }),
        createAgent: () => ({
            snapshot: async () => entries,
            act: async ({ steps }) => {
                const step = steps[0];
                calls.push(step);
                if (abortOn === step.action) controller.abort();
                // Deliberately commit after abort to test interruption inside a change.
                withSource('agent', () =>
                    actions.get(step.ref)(step.action, step.args)
                );
                await Promise.resolve();
                return failure
                    ? { ok: false, error: { message: 'Unavailable control' } }
                    : { ok: true };
            },
        }),
    });
    for (const source of [navigationSource, simulationSource]) {
        vm.runInContext(
            source
                .replace(/^import .*;\n/gm, '')
                .replace(/export function/g, 'function'),
            context
        );
    }
    const simulate = context.createBottomNavigationSimulation({
        querySelectorAll: () => [root],
    });
    return {
        calls,
        selected,
        sources,
        destinations,
        pages,
        initial,
        readState,
        get destroyed() {
            return destroyed;
        },
        run: () => simulate(controller.signal),
        cleanup: () => primitives.forEach((instance) => instance.destroy()),
    };
}

test('all eight previews perform SDK actions and restore the existing state', async () => {
    for (const kind of [
        'default',
        'bordered',
        'application',
        'pagination',
        'button-group',
        'card',
        'meeting',
        'video',
    ]) {
        const view = fixture(kind);
        try {
            await view.run();
            assert.ok(view.calls.length >= 3, kind);
            assert.equal(view.readState(), view.initial, kind);
            assert.equal(view.destroyed, true);
            if (kind === 'pagination')
                assert.equal(view.pages[0].label.textContent, '7 of 34');
            if (kind === 'meeting')
                assert.ok(view.selected.includes('show-participants'));
            if (view.sources.length)
                assert.ok(
                    view.sources.some((change) => change.source === 'agent')
                );
        } finally {
            view.cleanup();
        }
    }
});

test('interrupting an in-flight action restores late commits and stops the sequence', async () => {
    for (const [kind, abortOn] of [
        ['default', 'press'],
        ['pagination', 'next'],
        ['button-group', 'setValue'],
        ['meeting', 'setOpen'],
        ['video', 'setPressed'],
    ]) {
        const view = fixture(kind, { abortOn });
        try {
            await view.run();
            assert.equal(view.calls.at(-1).action, abortOn);
            assert.equal(view.readState(), view.initial, kind);
            assert.equal(view.destroyed, true);
        } finally {
            view.cleanup();
        }
    }
});

test('failed actions restore state and remove the selection overlay', async () => {
    const view = fixture('pagination', { failure: true });
    try {
        await assert.rejects(view.run(), /Unavailable control/);
        assert.equal(view.readState(), view.initial);
        assert.equal(view.destroyed, true);
    } finally {
        view.cleanup();
    }
});

test('canceling a navigation action keeps the current destination', async () => {
    const view = fixture('default');
    try {
        const button = view.destinations[1];
        button.addEventListener('action', (event) => event.preventDefault());
        button.dispatchEvent(new Event('action', { cancelable: true }));
        await Promise.resolve();
        assert.equal(view.readState(), view.initial);
    } finally {
        view.cleanup();
    }
});
