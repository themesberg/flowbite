import { createChange, definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Dropdown } from 'flowbite';

// Keep the native navigation, links, responsive classes, and Flowbite's
// floating positioning. This adapter owns the toggle listeners in SDK markup.
export const flowbiteMegaMenu = definePrimitive({
    name: 'flowbite-mega-menu',
    options: {
        onOpenChange: 'callback',
        onNavigationOpenChange: 'callback',
        onAction: 'callback',
    },
    state: () => ({ open: false, navigationOpen: false, value: {} }),
    api: (context) => {
        const change = createChange(context);
        let nav, host, trigger, panel, toggle, navigation, dropdown;
        let writing = false;
        const visible = (el) => !!el.getClientRects().length;
        const disabled = (el) =>
            el.matches(':disabled') ||
            !!el.closest('[inert], [aria-disabled="true"]');
        const controls = () => [
            ...nav.querySelectorAll('[data-mega-menu-item]'),
        ];
        const text = (el) =>
            (el?.textContent || '').replace(/\s+/g, ' ').trim();
        const getItems = () =>
            controls().map((el) => ({
                value: el.dataset.megaMenuItem,
                label:
                    el.getAttribute('aria-label') ||
                    text(el.querySelector('[data-mega-menu-label]') || el),
                description: text(
                    el.querySelector('[data-mega-menu-description]')
                ),
                href: el.getAttribute('href'),
                current: el.getAttribute('aria-current') || false,
                disabled: disabled(el),
                visible: visible(el),
                section: panel.contains(el) ? 'menu' : 'navigation',
            }));
        const isOpen = () =>
            dropdown
                ? dropdown.isVisible()
                : !panel.classList.contains('hidden');
        const isNavigationOpen = () => !navigation.classList.contains('hidden');
        const sync = () => {
            trigger.setAttribute('aria-expanded', String(isOpen()));
            toggle.setAttribute('aria-expanded', String(isNavigationOpen()));
            context.store.set({
                open: isOpen(),
                navigationOpen: isNavigationOpen(),
                value: {
                    navigationOpen: isNavigationOpen(),
                    mobile: visible(toggle),
                    items: getItems(),
                },
            });
        };
        const apply = (open) => {
            writing = true;
            try {
                if (dropdown) {
                    if (open !== dropdown.isVisible())
                        open ? dropdown.show() : dropdown.hide();
                } else panel.classList.toggle('hidden', !open);
            } finally {
                writing = false;
            }
            sync();
        };
        const setOpen = (open, event) => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (disabled(trigger)) throw new Error('This menu is disabled.');
            if (open && !visible(trigger))
                throw new Error('Open the mobile navigation first.');
            if (change('open', open, { reason: 'menu-toggle', event }))
                apply(open);
        };
        const setNavigationOpen = (open, event) => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for navigationOpen.');
            if (disabled(toggle))
                throw new Error('This navigation is disabled.');
            if (
                change('navigationOpen', open, {
                    reason: 'navigation-toggle',
                    event,
                })
            ) {
                navigation.classList.toggle('hidden', !open);
                sync();
            }
        };
        return {
            isOpen,
            isNavigationOpen,
            getItems,
            setOpen,
            setNavigationOpen,
            activate: (value) => {
                const matches = controls().filter(
                    (el) => el.dataset.megaMenuItem === value
                );
                if (matches.length !== 1)
                    throw new Error(
                        'Choose a unique item value from the snapshot.'
                    );
                const el = matches[0];
                if (!visible(el) || disabled(el))
                    throw new Error('This navigation item is unavailable.');
                el.click();
            },
            restore: (open, navigationOpen) => {
                navigation.classList.toggle('hidden', !navigationOpen);
                apply(open);
            },
            bind: (element) => {
                nav = element;
                host = nav.closest('flowbite-mega-menu');
                trigger = nav.querySelector('[data-mega-menu-toggle]');
                toggle = nav.querySelector(
                    '[data-mega-menu-navigation-toggle]'
                );
                panel = nav.querySelector('[data-mega-menu-panel]');
                navigation = nav.querySelector('[data-mega-menu-navigation]');
                trigger.setAttribute('aria-controls', panel.id);
                toggle.setAttribute('aria-controls', navigation.id);
                if (host.hasAttribute('floating')) {
                    const externalChange = (open) => {
                        if (writing) return;
                        if (!change('open', open, { reason: 'outside-press' }))
                            apply(!open);
                        else sync();
                    };
                    dropdown = new Dropdown(panel, trigger, {
                        triggerType: 'none',
                        placement: 'bottom',
                        onShow: () => externalChange(true),
                        onHide: () => externalChange(false),
                    });
                }
                const listeners = [];
                const on = (el, name, fn) => {
                    el.addEventListener(name, fn);
                    listeners.push(() => el.removeEventListener(name, fn));
                };
                on(trigger, 'click', (event) => setOpen(!isOpen(), event));
                on(toggle, 'click', (event) =>
                    setNavigationOpen(!isNavigationOpen(), event)
                );
                on(nav, 'click', (event) => {
                    const el = event.target.closest('[data-mega-menu-item]');
                    if (!el || !nav.contains(el)) return;
                    const item = getItems().find(
                        (item) => item.value === el.dataset.megaMenuItem
                    );
                    if (
                        disabled(el) ||
                        !visible(el) ||
                        dispatch(context, 'onAction', item, {
                            reason: 'link-press',
                            event,
                        })
                    ) {
                        event.preventDefault();
                        return;
                    }
                    // Native links still navigate normally. An application can
                    // cancel the action event and handle routing itself.
                    setOpen(false, event);
                    if (visible(toggle)) setNavigationOpen(false, event);
                });
                on(nav, 'keydown', (event) => {
                    if (event.key === 'Escape') {
                        if (isOpen()) {
                            event.preventDefault();
                            setOpen(false, event);
                            if (!isOpen())
                                trigger.focus({ preventScroll: true });
                        } else if (isNavigationOpen() && visible(toggle)) {
                            event.preventDefault();
                            setNavigationOpen(false, event);
                            if (!isNavigationOpen())
                                toggle.focus({ preventScroll: true });
                        }
                    } else if (
                        event.target === trigger &&
                        event.key === 'ArrowDown'
                    ) {
                        event.preventDefault();
                        setOpen(true, event);
                        if (isOpen())
                            controls()
                                .find(
                                    (el) =>
                                        panel.contains(el) &&
                                        visible(el) &&
                                        !disabled(el)
                                )
                                ?.focus({ preventScroll: true });
                    }
                });
                on(nav.ownerDocument.defaultView, 'resize', sync);
                apply(host.hasAttribute('default-open'));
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
                        'inert',
                        'aria-disabled',
                        'aria-current',
                        'aria-label',
                        'href',
                        'data-mega-menu-item',
                    ],
                });
                return () => {
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    writing = true;
                    if (dropdown?.isVisible()) dropdown.hide();
                    dropdown?.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (el, part) => part.api.bind(el) }),
    }),
    agent: {
        actions: ['setOpen', 'setNavigationOpen', 'activate'],
        items: (api) =>
            api.getItems().filter((item) => item.visible && !item.disabled),
    },
});

createParts(flowbiteMegaMenu, {
    root: {
        tag: 'flowbite-mega-menu',
        display: 'contents',
        target: (el) => el.firstElementChild,
        api: [
            'isOpen',
            'isNavigationOpen',
            'getItems',
            'setOpen',
            'setNavigationOpen',
            'activate',
            'restore',
        ],
    },
});
