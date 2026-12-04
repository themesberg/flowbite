import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const names = [
    'default',
    'dropdown',
    'multi-level',
    'sticky',
    'submenu',
    'search',
    'cta',
    'language',
    'user-menu',
    'mega-menu',
    'solid',
    'hamburger',
];
const snapshot = async (view) =>
    (await view.agent.query({ kind: 'flowbite-navbar' }))[0];
const act = async (view, action, args) =>
    view.agent.act({
        steps: [{ ref: (await snapshot(view)).ref, action, args }],
    });
for (const name of names) {
    test(`${name}: native navigation, real SDK actions, open-first sequence, and repeatable restoration`, async () => {
        const view = await loadPreview('navbar', name);
        try {
            const root = view.document.querySelector('flowbite-navbar');
            assert.equal(
                root.querySelector(
                    '[data-collapse-toggle],[data-dropdown-toggle]'
                ),
                null
            );
            const initial = JSON.stringify([
                root.api.getMenus(),
                root.api.getFields(),
            ]);
            assert(root.api.getMenus().every((menu) => !menu.open));
            const items = (await snapshot(view)).value.items;
            assert.equal(
                new Set(items.map((item) => item.value)).size,
                items.length
            );
            assert(items.some((item) => item.current === 'page'));
            const events = [];
            for (const type of ['openchange', 'action', 'valuechange'])
                root.addEventListener(type, (event) => {
                    if (event.detail.source === 'agent')
                        events.push([type, event.detail.value]);
                });
            for (let replay = 0; replay < 2; replay++) {
                events.length = 0;
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                if (name !== 'submenu') {
                    assert.equal(events[0][0], 'openchange');
                    assert.equal(events[0][1].open, true);
                    assert(
                        !events
                            .slice(
                                0,
                                events.findIndex(([type]) => type === 'action')
                            )
                            .some(
                                ([type, value]) =>
                                    type === 'openchange' && !value.open
                            )
                    );
                }
                assert.equal(
                    new Set(
                        events
                            .filter(([type]) => type === 'action')
                            .map(([, item]) => item.value)
                    ).size,
                    3
                );
                if (name === 'search')
                    assert(
                        events.some(
                            ([type, value]) =>
                                type === 'valuechange' &&
                                value.value === 'Flowbite components'
                        )
                    );
                if (name === 'multi-level')
                    assert(
                        events.some(
                            ([type, value]) =>
                                type === 'action' && value.value === 'overview'
                        )
                    );
                assert.equal(
                    JSON.stringify([root.api.getMenus(), root.api.getFields()]),
                    initial
                );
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

test('nested menus require visible parents; Escape and cancellation preserve state and focus', async () => {
    const view = await loadPreview('navbar', 'multi-level');
    try {
        const root = view.document.querySelector('flowbite-navbar');
        assert.equal(
            (await act(view, 'setOpen', ['multi-dropdown', true])).ok,
            false
        );
        await act(view, 'setOpen', ['navbar-multi-level-dropdown', true]);
        const cancel = (event) => event.preventDefault();
        root.addEventListener('openchange', cancel);
        await act(view, 'setOpen', ['multi-dropdown', true]);
        assert.equal(root.api.getMenus()[1].open, false);
        root.removeEventListener('openchange', cancel);
        const trigger = root.querySelector('#multiLevelDropdownButton');
        trigger.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'ArrowDown',
                bubbles: true,
            })
        );
        assert.equal(
            view.document.activeElement.textContent.trim(),
            'Dashboard'
        );
        await act(view, 'setOpen', ['doubleDropdown', true]);
        root.addEventListener('action', cancel);
        await act(view, 'activate', ['overview']);
        assert(root.api.getMenus().every((menu) => menu.open));
        root.removeEventListener('action', cancel);
        const link = root.querySelector('[data-navbar-item="overview"]');
        link.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(root.api.getMenus().at(-1).open, false);
        assert.equal(view.document.activeElement.id, 'doubleDropdownButton');
        assert.equal((await act(view, 'activate', ['overview'])).ok, false);
        await act(view, 'setOpen', ['navbar-multi-level-dropdown', false]);
        assert(root.api.getMenus().every((menu) => !menu.open));
    } finally {
        view.close();
    }
});

test('search shares cancelable native and agent events and restores a user query on abort', async () => {
    const view = await loadPreview('navbar', 'search');
    try {
        const root = view.document.querySelector('flowbite-navbar');
        root.api.setOpen('navbar-search', true);
        const input = view.document.getElementById('navbar-search-mobile');
        input.value = 'Existing query';
        root.api.sync();
        input.focus();
        const cancel = (event) => event.preventDefault();
        root.addEventListener('valuechange', cancel);
        await act(view, 'setValue', [input.id, 'Rejected']);
        assert.equal(input.value, 'Existing query');
        input.value = 'Also rejected';
        input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
        assert.equal(input.value, 'Existing query');
        root.removeEventListener('valuechange', cancel);
        const controller = new view.window.AbortController();
        root.addEventListener('valuechange', () => controller.abort(), {
            once: true,
        });
        await view.window.simulateAgent(controller.signal);
        assert.equal(input.value, 'Existing query');
        assert(root.api.getMenus()[0].open);
        assert.equal(view.document.activeElement, input);
        input.disabled = true;
        assert.equal(
            (await act(view, 'setValue', [input.id, 'Rejected'])).ok,
            false
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
