import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Dropdown } from 'flowbite';

export const flowbiteNavbar = definePrimitive({
    name: 'flowbite-navbar',
    options: {
        onOpenChange: 'callback',
        onAction: 'callback',
        onValueChange: 'callback',
    },
    state: () => ({ value: { menus: [], items: [], fields: [] } }),
    api: (context) => {
        let nav,
            menus = [];
        let writing = false;
        const visible = (el) => !!el.getClientRects().length;
        const disabled = (el) =>
            el.matches(':disabled') ||
            !!el.closest('[inert], [aria-disabled="true"]');
        const text = (el) =>
            (el?.textContent || '').replace(/\s+/g, ' ').trim();
        const controls = () => [...nav.querySelectorAll('[data-navbar-item]')];
        const fields = () => [...nav.querySelectorAll('[data-navbar-search]')];
        const isOpen = (menu) =>
            menu.dropdown
                ? menu.dropdown.isVisible()
                : !menu.panel.classList.contains('hidden');
        const getMenus = () =>
            menus.map((menu) => ({
                id: menu.panel.id,
                label: menu.panel.dataset.navbarLabel,
                kind: menu.kind,
                open: isOpen(menu),
                available: menu.triggers.some(
                    (el) => visible(el) && !disabled(el)
                ),
            }));
        const getItems = () =>
            controls().map((el) => ({
                value: el.dataset.navbarItem,
                label: el.getAttribute('aria-label') || text(el),
                description: text(
                    el.querySelector('[data-navbar-description]')
                ),
                href: el.getAttribute('href'),
                current: el.getAttribute('aria-current') || false,
                disabled: disabled(el),
                visible: visible(el),
                menu: el.closest('[data-navbar-panel]')?.id || null,
            }));
        const getFields = () =>
            fields().map((el) => ({
                id: el.id,
                label: el.getAttribute('aria-label'),
                value: el.value,
                disabled: disabled(el) || el.readOnly,
                visible: visible(el),
            }));
        const sync = () => {
            menus.forEach((menu) =>
                menu.triggers.forEach((el) =>
                    el.setAttribute('aria-expanded', String(isOpen(menu)))
                )
            );
            context.store.set({
                value: {
                    menus: getMenus(),
                    items: getItems(),
                    fields: getFields(),
                },
            });
        };
        const apply = (menu, open) => {
            const previousWriting = writing;
            writing = true;
            try {
                if (!open)
                    menus
                        .filter(
                            (child) =>
                                child !== menu &&
                                child.triggers.some((el) =>
                                    menu.panel.contains(el)
                                )
                        )
                        .forEach((child) => apply(child, false));
                if (menu.dropdown) {
                    if (open !== isOpen(menu))
                        open ? menu.dropdown.show() : menu.dropdown.hide();
                } else menu.panel.classList.toggle('hidden', !open);
            } finally {
                writing = previousWriting;
            }
            sync();
        };
        const findMenu = (id) => {
            const menu = menus.find((item) => item.panel.id === id);
            if (!menu) throw new Error('Choose a menu ID from the snapshot.');
            return menu;
        };
        const setOpen = (id, open, event) => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            const menu = findMenu(id);
            if (
                open &&
                !menu.triggers.some((el) => visible(el) && !disabled(el))
            )
                throw new Error(
                    'Open the parent navigation first, or choose an available menu.'
                );
            if (isOpen(menu) === open) return;
            if (
                !dispatch(
                    context,
                    'onOpenChange',
                    { id, open },
                    { reason: 'menu-toggle', event }
                )
            )
                apply(menu, open);
        };
        const setValue = (id, value) => {
            const input = fields().find((el) => el.id === id);
            if (!input || !visible(input) || disabled(input) || input.readOnly)
                throw new Error('Choose an available search field.');
            if (typeof value !== 'string')
                throw new Error('Use a string for the search value.');
            if (
                !dispatch(
                    context,
                    'onValueChange',
                    { id, value },
                    { reason: 'search-input' }
                )
            ) {
                input.value = value;
                sync();
            }
        };
        return {
            getMenus,
            getItems,
            getFields,
            setOpen,
            activate: (value) => {
                const matches = controls().filter(
                    (el) => el.dataset.navbarItem === value
                );
                if (
                    matches.length !== 1 ||
                    !visible(matches[0]) ||
                    disabled(matches[0])
                )
                    throw new Error(
                        'Choose a unique, available navigation item.'
                    );
                matches[0].click();
            },
            setValue,
            sync,
            restore: (states, values) => {
                menus.forEach((menu) => apply(menu, false));
                states
                    .filter((state) => state.open)
                    .forEach((state) => apply(findMenu(state.id), true));
                values.forEach(({ id, value }) => {
                    const input = fields().find((el) => el.id === id);
                    if (input) input.value = value;
                });
                sync();
            },
            bind: (element) => {
                nav = element;
                const doc = nav.ownerDocument;
                for (const trigger of nav.querySelectorAll(
                    '[data-navbar-toggle]'
                )) {
                    const id = trigger.dataset.navbarToggle;
                    let menu = menus.find((item) => item.panel.id === id);
                    if (!menu) {
                        menu = {
                            panel: doc.getElementById(id),
                            triggers: [],
                            kind: trigger.dataset.navbarKind || 'dropdown',
                        };
                        menus.push(menu);
                    }
                    menu.triggers.push(trigger);
                    trigger.setAttribute('aria-controls', id);
                }
                menus.forEach((menu) => {
                    const trigger = menu.triggers[0];
                    if (trigger.hasAttribute('data-navbar-floating')) {
                        const external = (open) => {
                            if (writing) return;
                            if (
                                dispatch(
                                    context,
                                    'onOpenChange',
                                    { id: menu.panel.id, open },
                                    { reason: 'outside-press' }
                                )
                            )
                                apply(menu, !open);
                            else {
                                if (!open)
                                    menus
                                        .filter(
                                            (child) =>
                                                child !== menu &&
                                                child.triggers.some((el) =>
                                                    menu.panel.contains(el)
                                                )
                                        )
                                        .forEach((child) =>
                                            apply(child, false)
                                        );
                                sync();
                            }
                        };
                        menu.dropdown = new Dropdown(menu.panel, trigger, {
                            triggerType: 'none',
                            placement:
                                trigger.dataset.navbarPlacement || 'bottom',
                            onShow: () => external(true),
                            onHide: () => external(false),
                        });
                    }
                });
                const listeners = [];
                const on = (el, name, fn) => {
                    el.addEventListener(name, fn);
                    listeners.push(() => el.removeEventListener(name, fn));
                };
                menus.forEach((menu) =>
                    menu.triggers.forEach((trigger) =>
                        on(trigger, 'click', (event) =>
                            setOpen(menu.panel.id, !isOpen(menu), event)
                        )
                    )
                );
                on(nav, 'click', (event) => {
                    const el = event.target.closest('[data-navbar-item]');
                    if (!el || !nav.contains(el)) return;
                    const item = getItems().find(
                        (item) => item.value === el.dataset.navbarItem
                    );
                    if (
                        disabled(el) ||
                        dispatch(context, 'onAction', item, {
                            reason: 'navigation-press',
                            event,
                        })
                    ) {
                        event.preventDefault();
                        return;
                    }
                    [...menus]
                        .reverse()
                        .filter(isOpen)
                        .forEach((menu) =>
                            setOpen(menu.panel.id, false, event)
                        );
                });
                on(nav, 'input', (event) => {
                    if (!event.target.matches('[data-navbar-search]')) return;
                    const input = event.target;
                    const previous =
                        context.store
                            .get()
                            .value.fields.find((field) => field.id === input.id)
                            ?.value || '';
                    if (
                        dispatch(
                            context,
                            'onValueChange',
                            { id: input.id, value: input.value },
                            { reason: 'search-input', event }
                        )
                    )
                        input.value = previous;
                    sync();
                });
                on(nav, 'keydown', (event) => {
                    const trigger = event.target.closest(
                        '[data-navbar-toggle]'
                    );
                    if (event.key === 'ArrowDown' && trigger) {
                        event.preventDefault();
                        const menu = findMenu(trigger.dataset.navbarToggle);
                        setOpen(menu.panel.id, true, event);
                        if (isOpen(menu))
                            [...menu.panel.querySelectorAll('a,button,input')]
                                .find((el) => visible(el) && !disabled(el))
                                ?.focus({ preventScroll: true });
                    } else if (event.key === 'Escape') {
                        const open = menus.filter(
                            (menu) =>
                                isOpen(menu) && menu.triggers.some(visible)
                        );
                        const menu =
                            [...open]
                                .reverse()
                                .find(
                                    (menu) =>
                                        menu.panel.contains(event.target) ||
                                        menu.triggers.includes(event.target)
                                ) || open.at(-1);
                        if (menu) {
                            event.preventDefault();
                            setOpen(menu.panel.id, false, event);
                            if (!isOpen(menu))
                                menu.triggers
                                    .find(visible)
                                    ?.focus({ preventScroll: true });
                        }
                    }
                });
                on(doc.defaultView, 'resize', sync);
                menus.forEach((menu) => apply(menu, false));
                sync();
                const observer = new MutationObserver(sync);
                observer.observe(nav, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'class',
                        'hidden',
                        'disabled',
                        'readonly',
                        'inert',
                        'aria-disabled',
                        'aria-label',
                        'aria-current',
                        'href',
                    ],
                });
                return () => {
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    writing = true;
                    menus.forEach((menu) => {
                        if (menu.dropdown?.isVisible()) menu.dropdown.hide();
                        menu.dropdown?.destroyAndRemoveInstance();
                    });
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (el, part) => part.api.bind(el) }),
    }),
    agent: {
        actions: ['setOpen', 'activate', 'setValue'],
        items: (api) =>
            api.getItems().filter((item) => item.visible && !item.disabled),
    },
});

createParts(flowbiteNavbar, {
    root: {
        tag: 'flowbite-navbar',
        display: 'contents',
        target: (el) => el.firstElementChild,
        api: [
            'getMenus',
            'getItems',
            'getFields',
            'setOpen',
            'activate',
            'setValue',
            'sync',
            'restore',
        ],
    },
});
