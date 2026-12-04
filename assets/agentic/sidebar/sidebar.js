import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Drawer, Dropdown } from 'flowbite';

export const flowbiteSidebar = definePrimitive({
    name: 'flowbite-sidebar',
    options: {
        onOpenChange: 'callback',
        onMenuChange: 'callback',
        onAction: 'callback',
        onDismiss: 'callback',
    },
    state: () => ({
        value: {
            open: false,
            persistent: false,
            menus: [],
            items: [],
            notices: [],
        },
    }),
    api: (context) => {
        let root, panel, drawer, media;
        let menus = [],
            writing = false,
            previousScrollLock = false;
        const persistent = () => !!media?.matches;
        const isOpen = () => persistent() || !!drawer?.isVisible();
        const visible = (el) =>
            !!el?.getClientRects().length && !el.closest('[inert], [hidden]');
        const disabled = (el) =>
            el.matches(':disabled') ||
            !!el.closest('[aria-disabled="true"], [inert]');
        const text = (el) =>
            (el?.textContent || '').replace(/\s+/g, ' ').trim();
        const controls = () => [
            ...root.querySelectorAll('[data-sidebar-item]'),
        ];
        const triggers = () => [
            ...root.querySelectorAll(
                '[data-sidebar-toggle], [data-sidebar-show]'
            ),
        ];
        const menuOpen = (menu) =>
            menu.dropdown
                ? menu.dropdown.isVisible()
                : !menu.panel.classList.contains('hidden');
        const getMenus = () =>
            menus.map((menu) => ({
                id: menu.panel.id,
                label: menu.panel.dataset.sidebarLabel,
                kind: menu.panel.dataset.sidebarMenu,
                open: menuOpen(menu),
                available: visible(menu.trigger) && !disabled(menu.trigger),
            }));
        const getItems = () =>
            controls().map((el) => ({
                value: el.dataset.sidebarItem,
                label: el.getAttribute('aria-label') || text(el),
                href: el.getAttribute('href'),
                current: el.getAttribute('aria-current') || false,
                disabled: disabled(el),
                visible: visible(el),
                menu: el.closest('[data-sidebar-menu]')?.id || null,
            }));
        const getNotices = () =>
            [...root.querySelectorAll('[data-sidebar-notice]')].map((el) => ({
                id: el.id,
                label: el.getAttribute('aria-label'),
                text: text(el),
                open: !el.classList.contains('hidden'),
                visible: visible(el),
            }));
        const getState = () => ({
            open: isOpen(),
            persistent: persistent(),
            menus: getMenus(),
            items: getItems(),
            notices: getNotices(),
        });
        const sync = () => {
            panel.toggleAttribute('inert', !isOpen());
            if (isOpen()) panel.removeAttribute('aria-hidden');
            else panel.setAttribute('aria-hidden', 'true');
            if (persistent()) {
                panel.removeAttribute('aria-modal');
                panel.removeAttribute('role');
            }
            triggers().forEach((el) =>
                el.setAttribute('aria-expanded', String(isOpen()))
            );
            menus.forEach((menu) =>
                menu.trigger.setAttribute(
                    'aria-expanded',
                    String(menuOpen(menu))
                )
            );
            context.store.set({ value: getState() });
        };
        const applyMenu = (menu, open) => {
            const before = writing;
            writing = true;
            try {
                if (menu.dropdown) {
                    if (open !== menuOpen(menu))
                        open ? menu.dropdown.show() : menu.dropdown.hide();
                } else menu.panel.classList.toggle('hidden', !open);
            } finally {
                writing = before;
            }
        };
        const applyOpen = (open) => {
            const before = writing;
            writing = true;
            try {
                if (open !== drawer.isVisible()) {
                    if (open) {
                        previousScrollLock =
                            root.ownerDocument.body.classList.contains(
                                'overflow-hidden'
                            );
                        drawer.show();
                    } else {
                        drawer.hide();
                        if (previousScrollLock)
                            root.ownerDocument.body.classList.add(
                                'overflow-hidden'
                            );
                    }
                }
                if (!open)
                    menus
                        .filter(
                            (menu) =>
                                menu.dropdown && panel.contains(menu.panel)
                        )
                        .forEach((menu) => applyMenu(menu, false));
            } finally {
                writing = before;
            }
            sync();
        };
        const setOpen = (open, event) => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (persistent()) {
                if (!open)
                    throw new Error(
                        'The sidebar stays visible at this viewport.'
                    );
                return;
            }
            if (open === isOpen()) return;
            if (open && !triggers().some((el) => visible(el) && !disabled(el)))
                throw new Error('Choose an available sidebar trigger.');
            if (
                dispatch(context, 'onOpenChange', open, {
                    reason: 'sidebar-toggle',
                    event,
                })
            )
                return;
            const ownedFocus = panel.contains(root.ownerDocument.activeElement);
            applyOpen(open);
            if (open)
                panel.querySelector('a,button')?.focus({ preventScroll: true });
            else if (ownedFocus)
                triggers().find(visible)?.focus({ preventScroll: true });
        };
        const findMenu = (id) => {
            const menu = menus.find((menu) => menu.panel.id === id);
            if (!menu)
                throw new Error('Choose a menu ID from the sidebar snapshot.');
            return menu;
        };
        const setMenuOpen = (id, open, event) => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            const menu = findMenu(id);
            if (open && (!visible(menu.trigger) || disabled(menu.trigger)))
                throw new Error('Open the sidebar before using its menu.');
            if (menuOpen(menu) === open) return;
            if (
                !dispatch(
                    context,
                    'onMenuChange',
                    { id, open },
                    { reason: 'menu-toggle', event }
                )
            ) {
                applyMenu(menu, open);
                sync();
            }
        };
        const dismiss = (id, event) => {
            const notice = [
                ...root.querySelectorAll('[data-sidebar-notice]'),
            ].find((el) => el.id === id);
            if (!notice || !visible(notice))
                throw new Error('Choose a visible sidebar notice.');
            const close = notice.querySelector('[data-sidebar-dismiss]');
            if (!close || disabled(close))
                throw new Error('This notice cannot be dismissed.');
            if (
                !dispatch(
                    context,
                    'onDismiss',
                    { id },
                    { reason: 'notice-dismiss', event }
                )
            ) {
                if (notice.contains(root.ownerDocument.activeElement))
                    panel
                        .querySelector('[data-sidebar-item]')
                        ?.focus({ preventScroll: true });
                notice.classList.add('hidden');
                sync();
            }
        };
        return {
            getState,
            getMenus,
            getItems,
            getNotices,
            setOpen,
            setMenuOpen,
            dismiss,
            sync,
            activate: (value) => {
                const matches = controls().filter(
                    (el) => el.dataset.sidebarItem === value
                );
                if (
                    matches.length !== 1 ||
                    !visible(matches[0]) ||
                    disabled(matches[0])
                )
                    throw new Error('Choose a unique, visible sidebar item.');
                matches[0].click();
            },
            restore: (state) => {
                applyOpen(!persistent() && state.open);
                menus.forEach((menu) =>
                    applyMenu(
                        menu,
                        !!state.menus.find((item) => item.id === menu.panel.id)
                            ?.open
                    )
                );
                state.notices.forEach((notice) => {
                    const el = [
                        ...root.querySelectorAll('[data-sidebar-notice]'),
                    ].find((el) => el.id === notice.id);
                    el?.classList.toggle('hidden', !notice.open);
                });
                sync();
            },
            bind: (element) => {
                root = element;
                panel = root.querySelector('[data-sidebar-panel]');
                const doc = root.ownerDocument;
                const query = root.parentElement.getAttribute('persistent-at');
                media = query ? doc.defaultView.matchMedia(query) : null;
                drawer = new Drawer(panel, {
                    onHide: () => {
                        if (writing) return;
                        if (previousScrollLock)
                            doc.body.classList.add('overflow-hidden');
                        if (
                            dispatch(context, 'onOpenChange', false, {
                                reason: 'outside-press',
                            })
                        )
                            applyOpen(true);
                        else {
                            if (previousScrollLock)
                                doc.body.classList.add('overflow-hidden');
                            if (panel.contains(doc.activeElement))
                                triggers()
                                    .find(visible)
                                    ?.focus({ preventScroll: true });
                            sync();
                        }
                    },
                });
                menus = [...root.querySelectorAll('[data-sidebar-menu]')].map(
                    (menuPanel) => ({
                        panel: menuPanel,
                        trigger: [
                            ...root.querySelectorAll(
                                '[data-sidebar-menu-toggle]'
                            ),
                        ].find(
                            (el) =>
                                el.dataset.sidebarMenuToggle === menuPanel.id
                        ),
                    })
                );
                menus.forEach((menu) => {
                    menu.trigger.setAttribute('aria-controls', menu.panel.id);
                    if (menu.panel.dataset.sidebarMenu === 'dropdown') {
                        menu.dropdown = new Dropdown(menu.panel, menu.trigger, {
                            triggerType: 'none',
                            placement: 'bottom',
                            onHide: () => {
                                if (writing) return;
                                if (
                                    dispatch(
                                        context,
                                        'onMenuChange',
                                        { id: menu.panel.id, open: false },
                                        { reason: 'outside-press' }
                                    )
                                )
                                    applyMenu(menu, true);
                                sync();
                            },
                        });
                    }
                });
                const listeners = [];
                const on = (el, name, fn, options) => {
                    el.addEventListener(name, fn, options);
                    listeners.push(() =>
                        el.removeEventListener(name, fn, options)
                    );
                };
                on(root, 'click', (event) => {
                    const el = event.target.closest('button,a');
                    if (!el || !root.contains(el) || disabled(el)) {
                        if (el) event.preventDefault();
                        return;
                    }
                    if (el.hasAttribute('data-sidebar-toggle'))
                        setOpen(!isOpen(), event);
                    else if (el.hasAttribute('data-sidebar-show'))
                        setOpen(true, event);
                    else if (el.hasAttribute('data-sidebar-hide'))
                        setOpen(false, event);
                    else if (el.hasAttribute('data-sidebar-menu-toggle')) {
                        const menu = findMenu(el.dataset.sidebarMenuToggle);
                        setMenuOpen(menu.panel.id, !menuOpen(menu), event);
                    } else if (el.hasAttribute('data-sidebar-dismiss'))
                        dismiss(el.dataset.sidebarDismiss, event);
                    else if (el.hasAttribute('data-sidebar-item')) {
                        const item = getItems().find(
                            (item) => item.value === el.dataset.sidebarItem
                        );
                        if (
                            dispatch(context, 'onAction', item, {
                                reason: 'navigation-press',
                                event,
                            })
                        )
                            event.preventDefault();
                        else if (item.menu && findMenu(item.menu).dropdown)
                            setMenuOpen(item.menu, false, event);
                    }
                });
                on(
                    doc,
                    'keydown',
                    (event) => {
                        if (event.key === 'Escape') {
                            const menu = [...menus]
                                .reverse()
                                .find(
                                    (menu) =>
                                        menuOpen(menu) &&
                                        (menu.panel.contains(event.target) ||
                                            menu.trigger === event.target ||
                                            menu.dropdown)
                                );
                            if (menu) {
                                event.preventDefault();
                                event.stopPropagation();
                                setMenuOpen(menu.panel.id, false, event);
                                if (!menuOpen(menu))
                                    menu.trigger.focus({ preventScroll: true });
                            } else if (!persistent() && isOpen()) {
                                event.preventDefault();
                                event.stopPropagation();
                                setOpen(false, event);
                            }
                        } else if (
                            event.key === 'Tab' &&
                            !persistent() &&
                            isOpen()
                        ) {
                            const focusable = [
                                ...panel.querySelectorAll(
                                    'a[href],button,[tabindex="0"]'
                                ),
                            ].filter((el) => visible(el) && !disabled(el));
                            const first = focusable[0],
                                last = focusable.at(-1);
                            if (
                                event.shiftKey &&
                                (!panel.contains(doc.activeElement) ||
                                    doc.activeElement === first)
                            ) {
                                event.preventDefault();
                                last?.focus();
                            } else if (
                                !event.shiftKey &&
                                (!panel.contains(doc.activeElement) ||
                                    doc.activeElement === last)
                            ) {
                                event.preventDefault();
                                first?.focus();
                            }
                        }
                    },
                    true
                );
                on(root, 'keydown', (event) => {
                    if (event.key !== 'ArrowDown') return;
                    const trigger = event.target.closest(
                        '[data-sidebar-menu-toggle]'
                    );
                    if (!trigger) return;
                    event.preventDefault();
                    const menu = findMenu(trigger.dataset.sidebarMenuToggle);
                    setMenuOpen(menu.panel.id, true, event);
                    if (menuOpen(menu))
                        menu.panel
                            .querySelector('a,button')
                            ?.focus({ preventScroll: true });
                });
                if (media) on(media, 'change', () => applyOpen(false));
                on(doc.defaultView, 'resize', sync);
                sync();
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'class',
                        'aria-current',
                        'aria-disabled',
                        'aria-label',
                        'disabled',
                        'href',
                    ],
                });
                return () => {
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    writing = true;
                    if (drawer.isVisible()) {
                        drawer.hide();
                        if (previousScrollLock)
                            doc.body.classList.add('overflow-hidden');
                    }
                    drawer.destroyAndRemoveInstance();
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
        actions: ['setOpen', 'setMenuOpen', 'activate', 'dismiss'],
        items: (api) =>
            api.getItems().filter((item) => item.visible && !item.disabled),
    },
});

createParts(flowbiteSidebar, {
    root: {
        tag: 'flowbite-sidebar',
        display: 'contents',
        target: (el) => el.firstElementChild,
        api: [
            'getState',
            'getMenus',
            'getItems',
            'getNotices',
            'setOpen',
            'setMenuOpen',
            'activate',
            'dismiss',
            'sync',
            'restore',
        ],
    },
});
