import '../assets/agentic/sidebar/sidebar';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
import { createHighlighter } from './docs-agent-highlight';

function pause(milliseconds, signal) {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        const timer = setTimeout(finish, milliseconds);
        signal.addEventListener('abort', finish, { once: true });
    });
}

export function createSidebarSimulation(wrapper) {
    const root = wrapper.querySelector('flowbite-sidebar');
    const doc = wrapper.ownerDocument;
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const state = root.api.getState();
        const active = doc.activeElement;
        const scroll = [
            ...root.querySelectorAll('*'),
            doc.scrollingElement || doc.documentElement,
        ].map((el) => [el, el.scrollLeft, el.scrollTop]);
        const restore = () => {
            selection.clear();
            root.api.restore(state);
            scroll.forEach(([el, left, top]) => {
                el.scrollLeft = left;
                el.scrollTop = top;
            });
            if (active?.isConnected && active !== doc.body)
                active.focus({ preventScroll: true });
            else doc.activeElement?.blur();
        };
        const act = async (action, args) => {
            if (signal.aborted) return;
            const entries = await agent.query({ kind: 'flowbite-sidebar' });
            if (signal.aborted) return;
            const entry = entries.find(
                (entry) => elementOf(entry.ref) === root.firstElementChild
            );
            if (!entry) throw new Error('The sidebar is unavailable.');
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The sidebar action failed.'
                );
        };
        const highlight = async (el) => {
            if (signal.aborted || !el) return;
            // Scroll only the sidebar's own containers, never the docs page.
            for (
                let parent = el.parentElement;
                parent && root.contains(parent);
                parent = parent.parentElement
            ) {
                if (
                    !['auto', 'scroll'].includes(
                        doc.defaultView.getComputedStyle(parent).overflowY
                    )
                )
                    continue;
                const bounds = el.getBoundingClientRect(),
                    container = parent.getBoundingClientRect();
                if (bounds.top < container.top + 16)
                    parent.scrollTop -= container.top + 16 - bounds.top;
                else if (bounds.bottom > container.bottom - 24)
                    parent.scrollTop += bounds.bottom - container.bottom + 24;
            }
            selection.select(el, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        const itemElement = (value) =>
            [...root.querySelectorAll('[data-sidebar-item]')].find(
                (el) => el.dataset.sidebarItem === value
            );
        const activate = async (value) => {
            await highlight(itemElement(value));
            await act('activate', [value]);
            await pause(450, signal);
        };
        const openMenu = async (menu) => {
            if (
                signal.aborted ||
                root.api.getMenus().find((item) => item.id === menu.id)?.open
            )
                return;
            const trigger = [
                ...root.querySelectorAll('[data-sidebar-menu-toggle]'),
            ].find((el) => el.dataset.sidebarMenuToggle === menu.id);
            await highlight(trigger);
            await act('setMenuOpen', [menu.id, true]);
            await pause(250, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            if (!state.open) {
                await highlight(
                    root.querySelector(
                        '[data-sidebar-show], [data-sidebar-toggle]'
                    )
                );
                await act('setOpen', [true]);
                await pause(300, signal);
            }
            if (signal.aborted) return;
            await agent.snapshot();
            const submenus = root.api
                .getMenus()
                .filter((menu) => menu.kind === 'submenu' && menu.available);
            for (const menu of submenus) {
                await openMenu(menu);
                for (const item of root.api
                    .getItems()
                    .filter(
                        (item) =>
                            item.menu === menu.id &&
                            item.visible &&
                            !item.disabled
                    )
                    .slice(0, 2)) {
                    if (signal.aborted) return;
                    await activate(item.value);
                }
            }
            for (const value of submenus.length
                ? ['inbox', 'users']
                : ['dashboard', 'inbox', 'users']) {
                if (signal.aborted) return;
                if (
                    root.api
                        .getItems()
                        .some(
                            (item) =>
                                item.value === value &&
                                item.visible &&
                                !item.disabled
                        )
                )
                    await activate(value);
            }
            for (const notice of root.api
                .getNotices()
                .filter((notice) => notice.visible)) {
                if (signal.aborted) return;
                const el = doc.getElementById(notice.id);
                await highlight(el);
                const cta = el.querySelector('[data-sidebar-item]');
                if (cta) await activate(cta.dataset.sidebarItem);
                await highlight(el.querySelector('[data-sidebar-dismiss]'));
                await act('dismiss', [notice.id]);
                await pause(450, signal);
            }
            const dropdowns = root.api
                .getMenus()
                .filter((menu) => menu.kind === 'dropdown' && menu.available);
            if (dropdowns.length && !state.persistent && !signal.aborted)
                await act('setOpen', [false]);
            for (const menu of dropdowns) {
                for (const value of ['user-settings', 'user-earnings']) {
                    if (signal.aborted) return;
                    await openMenu(menu);
                    if (
                        root.api
                            .getItems()
                            .some(
                                (item) =>
                                    item.value === value &&
                                    item.visible &&
                                    !item.disabled
                            )
                    )
                        await activate(value);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
