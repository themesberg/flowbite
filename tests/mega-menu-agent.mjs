import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const snapshot = async (view) =>
    (await view.agent.query({ kind: 'flowbite-mega-menu' }))[0];
const act = async (view, action, args) => {
    const entry = await snapshot(view);
    return view.agent.act({ steps: [{ ref: entry.ref, action, args }] });
};

for (const name of ['default', 'icons', 'full-width', 'cta', 'image']) {
    test(`${name}: reads native navigation, opens before choosing a destination, and restores after replay`, async () => {
        const view = await loadPreview('mega-menu', name);
        try {
            const root = view.document.querySelector('flowbite-mega-menu');
            const panel = root.querySelector('[data-mega-menu-panel]');
            const nav = root.querySelector('nav');
            assert.ok(nav.getAttribute('aria-label'));
            assert.equal(
                nav.querySelector(
                    '[data-dropdown-toggle], [data-collapse-toggle]'
                ),
                null
            );
            assert.equal(
                nav.querySelector('a button'),
                null,
                'No nested interactive CTA'
            );
            assert.equal(root.api.isOpen(), false);
            assert.equal(root.api.isNavigationOpen(), false);
            assert.equal(
                (await snapshot(view)).value.items.find(
                    (item) => item.label === 'Home'
                ).current,
                'page'
            );
            const items = root.api.getItems();
            assert.equal(
                new Set(items.map((item) => item.value)).size,
                items.length
            );
            const events = [];
            ['openchange', 'navigationopenchange', 'action'].forEach((type) =>
                root.addEventListener(type, (event) => {
                    if (event.detail.source === 'agent')
                        events.push([type, event.detail.value]);
                })
            );
            for (let replay = 0; replay < 2; replay++) {
                events.length = 0;
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert.deepEqual(events.slice(0, 2), [
                    ['navigationopenchange', true],
                    ['openchange', true],
                ]);
                assert.equal(
                    events.filter(([type]) => type === 'action').length,
                    1
                );
                assert.equal(events.at(-1)[0], 'navigationopenchange');
                assert.equal(root.api.isOpen(), false);
                assert.equal(root.api.isNavigationOpen(), false);
                assert.ok(panel.classList.contains('hidden'));
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('menu actions reject hidden or disabled destinations and expose current link metadata', async () => {
    const view = await loadPreview('mega-menu', 'full-width');
    try {
        assert.equal(
            (await act(view, 'activate', ['online-stores'])).ok,
            false
        );
        assert.equal(
            (await act(view, 'setOpen', [true])).ok,
            false,
            'Mobile navigation must open first'
        );
        assert.equal((await act(view, 'setNavigationOpen', [true])).ok, true);
        assert.equal((await act(view, 'setOpen', [true])).ok, true);
        const link = view.document.querySelector(
            '[data-mega-menu-item="online-stores"]'
        );
        link.setAttribute('aria-disabled', 'true');
        assert.equal(
            (await act(view, 'activate', ['online-stores'])).ok,
            false
        );
        link.removeAttribute('aria-disabled');
        link.setAttribute('href', '/stores');
        link.setAttribute('aria-current', 'page');
        await turn();
        const entry = (await snapshot(view)).value.items.find(
            (item) => item.value === 'online-stores'
        );
        assert.equal(entry.href, '/stores');
        assert.equal(entry.current, 'page');
        assert.match(entry.description, /third-party tools/);
        let clicked = false;
        link.addEventListener('click', () => {
            clicked = true;
        });
        assert.equal((await act(view, 'activate', ['online-stores'])).ok, true);
        assert.equal(clicked, true);
        assert.equal((await snapshot(view)).open, false);
    } finally {
        view.close();
    }
});

test('cancelable agent events and native keyboard controls operate the same menu instance', async () => {
    const view = await loadPreview('mega-menu', 'default');
    try {
        const root = view.document.querySelector('flowbite-mega-menu');
        const toggle = root.querySelector('[data-mega-menu-navigation-toggle]');
        const trigger = root.querySelector('[data-mega-menu-toggle]');
        toggle.click();
        assert.equal(root.api.isNavigationOpen(), true);
        const cancel = (event) => event.preventDefault();
        root.addEventListener('openchange', cancel);
        await act(view, 'setOpen', [true]);
        assert.equal(root.api.isOpen(), false);
        root.removeEventListener('openchange', cancel);
        trigger.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'ArrowDown',
                bubbles: true,
            })
        );
        assert.equal(root.api.isOpen(), true);
        assert.equal(
            view.document.activeElement.textContent.trim(),
            'About Us'
        );
        root.addEventListener('action', cancel);
        await act(view, 'activate', ['library']);
        assert.equal(
            root.api.isOpen(),
            true,
            'Canceled navigation leaves the menu open'
        );
        root.removeEventListener('action', cancel);
        view.document.activeElement.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(root.api.isOpen(), false);
        assert.equal(view.document.activeElement, trigger);
        trigger.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(root.api.isNavigationOpen(), false);
        assert.equal(view.document.activeElement, toggle);
        root.remove();
        await turn();
        assert.equal(
            Object.keys(view.window.FlowbiteInstances.getInstances('Dropdown'))
                .length,
            0
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('abort during open restores the initial menu and focus, including an already open menu', async () => {
    const view = await loadPreview('mega-menu', 'cta');
    try {
        const root = view.document.querySelector('flowbite-mega-menu');
        const active = view.document.createElement('input');
        view.document.body.append(active);
        active.focus();
        const controller = new view.window.AbortController();
        const cancel = (event) => {
            if (event.detail.value) controller.abort();
        };
        root.addEventListener('openchange', cancel);
        await view.window.simulateAgent(controller.signal);
        assert.equal(controller.signal.aborted, true);
        assert.equal(root.api.isOpen(), false);
        assert.equal(root.api.isNavigationOpen(), false);
        assert.equal(view.document.activeElement, active);
        root.removeEventListener('openchange', cancel);
        root.api.restore(true, true);
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(root.api.isOpen(), true);
        assert.equal(root.api.isNavigationOpen(), true);
        assert.equal(view.document.activeElement, active);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
