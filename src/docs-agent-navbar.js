import '../assets/agentic/navbar/navbar';
import { createAgent } from '@ui-sdk/web/agent';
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

export function createNavbarSimulation(wrapper) {
    const root = wrapper.querySelector('flowbite-navbar');
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const menus = root.api.getMenus(),
            fields = root.api.getFields();
        const active = document.activeElement;
        const scroll = [
            document.defaultView.scrollX,
            document.defaultView.scrollY,
        ];
        const restore = () => {
            selection.clear();
            root.api.restore(menus, fields);
            document.defaultView.scrollTo(...scroll);
            if (active?.isConnected && active !== document.body)
                active.focus({ preventScroll: true });
            else document.activeElement?.blur();
        };
        const act = async (action, args) => {
            if (signal.aborted) return;
            const [entry] = await agent.query({ kind: 'flowbite-navbar' });
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The navbar action failed.'
                );
        };
        const highlight = async (el) => {
            if (signal.aborted || !el) return;
            selection.select(el, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            const ordered = [
                ...menus.filter((menu) => menu.kind === 'navigation'),
                ...menus.filter((menu) => menu.kind !== 'navigation'),
            ];
            const openMenus = async (required) => {
                for (const menu of ordered) {
                    if (signal.aborted) return;
                    if (required && !required.has(menu.id)) continue;
                    const current = root.api
                        .getMenus()
                        .find((item) => item.id === menu.id);
                    if (!current.available || current.open) continue;
                    const trigger = [
                        ...root.querySelectorAll('[data-navbar-toggle]'),
                    ].find(
                        (el) =>
                            el.dataset.navbarToggle === menu.id &&
                            el.getClientRects().length
                    );
                    await highlight(trigger);
                    await act('setOpen', [menu.id, true]);
                    await pause(250, signal);
                }
            };
            await openMenus();
            if (signal.aborted) return;
            await agent.snapshot();
            const field = root.api
                .getFields()
                .find((field) => field.visible && !field.disabled);
            if (field) {
                await highlight(document.getElementById(field.id));
                await act('setValue', [field.id, 'Flowbite components']);
                await pause(550, signal);
            }
            const items = root.api
                .getItems()
                .filter((item) => item.visible && !item.disabled);
            const candidates = items.filter(
                (item) =>
                    !item.current &&
                    !['flowbite', 'sign-out', 'english-us'].includes(
                        item.value
                    ) &&
                    !item.href?.startsWith('tel:')
            );
            const primary =
                candidates.find((item) =>
                    [
                        'overview',
                        'settings',
                        'deutsch',
                        'online-stores',
                        'get-started',
                    ].includes(item.value)
                ) ||
                candidates[0] ||
                items[0];
            const choices = [
                primary,
                ...candidates.filter((item) => item.menu === primary?.menu),
                ...candidates,
                ...items.filter((item) => item.current),
            ]
                .filter(
                    (item, index, list) =>
                        item &&
                        list.findIndex(
                            (other) => other?.value === item.value
                        ) === index
                )
                .slice(0, 3);
            for (const item of choices) {
                if (signal.aborted) return;
                const el = [
                    ...root.querySelectorAll('[data-navbar-item]'),
                ].find((el) => el.dataset.navbarItem === item.value);
                // Link selection closes its menus. Reopen the target's parent
                // chain before choosing the next destination.
                const required = new Set();
                let panel = el.closest('[data-navbar-panel]');
                while (panel && !required.has(panel.id)) {
                    required.add(panel.id);
                    const trigger = [
                        ...root.querySelectorAll('[data-navbar-toggle]'),
                    ].find(
                        (trigger) => trigger.dataset.navbarToggle === panel.id
                    );
                    panel = trigger?.closest('[data-navbar-panel]');
                }
                await openMenus(required);
                await highlight(el);
                await act('activate', [item.value]);
                await pause(400, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
