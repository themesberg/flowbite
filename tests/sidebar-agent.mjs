import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const names = [
    'default',
    'multi-level',
    'separator',
    'cta',
    'logo',
    'navbar',
    'off-canvas',
];
const plain = (value) => JSON.parse(JSON.stringify(value));
const snapshot = async (view) =>
    (await view.agent.query({ kind: 'flowbite-sidebar' }))[0];
const act = async (view, action, args) =>
    view.agent.act({
        steps: [{ ref: (await snapshot(view)).ref, action, args }],
    });

for (const name of names) {
    test(`${name}: reads navigation, opens before interacting, and restores after replay or stopping`, async () => {
        const view = await loadPreview('sidebar', name);
        try {
            const root = view.document.querySelector('flowbite-sidebar');
            assert(
                !root.querySelector(
                    '[data-drawer-target],[data-drawer-toggle],[data-drawer-show],[data-drawer-hide],[data-collapse-toggle],[data-dropdown-toggle],[data-dismiss-target]'
                )
            );
            const initial = plain(root.api.getState());
            assert.equal(initial.open, false);
            assert.equal(initial.persistent, false);
            assert.equal(
                new Set(initial.items.map((item) => item.value)).size,
                initial.items.length
            );
            assert(initial.items.some((item) => item.label.includes('Inbox')));
            assert.deepEqual(plain((await snapshot(view)).value), initial);
            const events = [];
            for (const type of [
                'openchange',
                'menuchange',
                'action',
                'dismiss',
            ])
                root.addEventListener(type, (event) => {
                    if (event.detail.source === 'agent')
                        events.push([type, plain(event.detail.value)]);
                });
            const focus = view.document.createElement('button');
            view.document.body.append(focus);
            focus.focus();
            for (let replay = 0; replay < 2; replay++) {
                events.length = 0;
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert.deepEqual(events[0], ['openchange', true]);
                const actions = events
                    .filter(([type]) => type === 'action')
                    .map(([, value]) => value.value);
                assert(actions.includes('inbox'));
                assert(actions.includes('users'));
                if (
                    ['multi-level', 'separator', 'cta', 'off-canvas'].includes(
                        name
                    )
                ) {
                    assert(actions.includes('ecommerce-products'));
                    assert(actions.includes('ecommerce-billing'));
                    assert(
                        events.some(
                            ([type, value]) =>
                                type === 'menuchange' && value.open
                        )
                    );
                }
                if (name === 'navbar') {
                    assert(actions.includes('user-settings'));
                    assert(actions.includes('user-earnings'));
                }
                if (name === 'cta') {
                    assert(actions.includes('turn-off-now'));
                    assert(events.some(([type]) => type === 'dismiss'));
                }
                assert.deepEqual(plain(root.api.getState()), initial);
                assert.equal(
                    view.document.querySelectorAll('[drawer-backdrop]').length,
                    0
                );
                assert(
                    !view.document.body.classList.contains('overflow-hidden')
                );
                assert.equal(view.document.activeElement, focus);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            const controller = new view.window.AbortController();
            root.addEventListener('action', () => controller.abort(), {
                once: true,
            });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert(controller.signal.aborted);
            assert.deepEqual(plain(root.api.getState()), initial);
            assert.equal(view.document.activeElement, focus);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.equal(
                view.document.querySelector('[drawer-backdrop]'),
                null
            );
            await view.window.simulateAgent(controller.signal);
            assert.deepEqual(plain(root.api.getState()), initial);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('hidden and disabled items are refused; opening, expanding, and navigation are cancelable', async () => {
    const view = await loadPreview('sidebar', 'multi-level');
    try {
        const root = view.document.querySelector('flowbite-sidebar');
        const cancel = (event) => event.preventDefault();
        assert(!(await act(view, 'activate', ['dashboard'])).ok);
        assert(
            !(await act(view, 'setMenuOpen', ['dropdown-example', true])).ok
        );
        root.addEventListener('openchange', cancel);
        await act(view, 'setOpen', [true]);
        assert(!root.api.getState().open);
        root.removeEventListener('openchange', cancel);
        await act(view, 'setOpen', [true]);
        assert(root.api.getState().open);
        assert(view.document.querySelector('[drawer-backdrop]'));
        assert(!(await act(view, 'activate', ['ecommerce-billing'])).ok);
        root.addEventListener('menuchange', cancel);
        await act(view, 'setMenuOpen', ['dropdown-example', true]);
        assert(!root.api.getMenus()[0].open);
        root.removeEventListener('menuchange', cancel);
        await act(view, 'setMenuOpen', ['dropdown-example', true]);
        assert(root.api.getMenus()[0].open);
        const link = root.querySelector(
            '[data-sidebar-item="ecommerce-billing"]'
        );
        let prevented = false;
        root.addEventListener('action', cancel);
        root.firstElementChild.addEventListener('click', (event) => {
            prevented = event.defaultPrevented;
        });
        await act(view, 'activate', ['ecommerce-billing']);
        assert(prevented);
        root.removeEventListener('action', cancel);
        link.setAttribute('aria-disabled', 'true');
        await turn();
        assert(!(await act(view, 'activate', ['ecommerce-billing'])).ok);
        const inbox = root.querySelector('[data-sidebar-item="inbox"]');
        inbox.setAttribute('aria-current', 'page');
        inbox.querySelector('span:last-child').textContent = '9';
        await turn();
        const item = (await snapshot(view)).value.items.find(
            (item) => item.value === 'inbox'
        );
        assert.equal(item.current, 'page');
        assert(item.label.includes('9'));
        const duplicate = inbox.cloneNode(true);
        inbox.after(duplicate);
        assert(!(await act(view, 'activate', ['inbox'])).ok);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('keyboard menus, focus trap, Escape, and backdrop dismissal preserve focus and scroll locks', async () => {
    const view = await loadPreview('sidebar', 'multi-level');
    try {
        const root = view.document.querySelector('flowbite-sidebar'),
            panel = root.querySelector('[data-sidebar-panel]');
        const toggle = root.querySelector('[data-sidebar-toggle]'),
            menu = root.querySelector('[data-sidebar-menu-toggle]');
        const key = (el, key, extra = {}) =>
            el.dispatchEvent(
                new view.window.KeyboardEvent('keydown', {
                    key,
                    bubbles: true,
                    cancelable: true,
                    ...extra,
                })
            );
        toggle.click();
        assert(root.api.getState().open);
        const links = [...panel.querySelectorAll('a')].filter(
            (el) => !el.closest('.hidden')
        );
        links.at(-1).focus();
        key(links.at(-1), 'Tab');
        assert.equal(view.document.activeElement, links[0]);
        key(links[0], 'Tab', { shiftKey: true });
        assert.equal(view.document.activeElement, links.at(-1));
        menu.focus();
        key(menu, 'ArrowDown');
        assert(root.api.getMenus()[0].open);
        const nested = panel.querySelector(
            '[data-sidebar-item="ecommerce-products"]'
        );
        assert.equal(view.document.activeElement, nested);
        key(nested, 'Escape');
        assert(!root.api.getMenus()[0].open);
        assert(root.api.getState().open);
        assert.equal(view.document.activeElement, menu);
        key(menu, 'Escape');
        assert(!root.api.getState().open);
        assert.equal(view.document.activeElement, toggle);
        assert(!view.document.body.classList.contains('overflow-hidden'));
        view.document.body.classList.add('overflow-hidden');
        toggle.click();
        const cancel = (event) => {
            if (!event.detail.value) event.preventDefault();
        };
        root.addEventListener('openchange', cancel);
        view.document.querySelector('[drawer-backdrop]').click();
        assert(root.api.getState().open);
        assert.equal(
            view.document.querySelectorAll('[drawer-backdrop]').length,
            1
        );
        root.removeEventListener('openchange', cancel);
        view.document.querySelector('[drawer-backdrop]').click();
        assert(!root.api.getState().open);
        assert(view.document.body.classList.contains('overflow-hidden'));
        assert.equal(view.document.activeElement, toggle);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('CTA dismissal is cancelable and disconnecting an open sidebar removes its backdrop', async () => {
    const view = await loadPreview('sidebar', 'cta');
    try {
        const root = view.document.querySelector('flowbite-sidebar');
        await act(view, 'setOpen', [true]);
        const notice = root.api.getNotices()[0],
            close = root.querySelector('[data-sidebar-dismiss]');
        const cancel = (event) => event.preventDefault();
        root.addEventListener('dismiss', cancel);
        await act(view, 'dismiss', [notice.id]);
        assert(root.api.getNotices()[0].open);
        root.removeEventListener('dismiss', cancel);
        close.focus();
        close.click();
        assert(!root.api.getNotices()[0].open);
        assert.equal(
            view.document.activeElement,
            root.querySelector('[data-sidebar-item]')
        );
        assert(!(await act(view, 'dismiss', [notice.id])).ok);
        root.remove();
        await turn();
        assert.equal(view.document.querySelector('[drawer-backdrop]'), null);
        assert(!view.document.body.classList.contains('overflow-hidden'));
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
