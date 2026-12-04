import { createChange, definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Popover } from 'flowbite';

// Flowbite owns positioning, arrows, and transitions. This adapter exposes the
// same popover and its native controls through the UI SDK agent bridge.
export const flowbitePopover = definePrimitive({
    name: 'flowbite-popover',
    options: { onOpenChange: 'callback', onAction: 'callback' },
    state: () => ({ open: false, value: { items: [] }, disabled: false }),
    api: (context) => {
        const change = createChange(context);
        let host, trigger, panel, popover, timer;
        let writing = false;
        let restoringFocus = false;
        const disabled = (el) =>
            el.disabled || el.getAttribute('aria-disabled') === 'true';
        const controls = () =>
            [...panel.querySelectorAll('[data-popover-action]')].filter(
                (el) => !el.closest('flowbite-dropdown')
            );
        const label = (el) =>
            el.getAttribute('aria-label') ||
            el.textContent.replace(/\s+/g, ' ').trim();
        const items = () =>
            controls().map((el) => ({
                value: el.dataset.popoverAction,
                label: label(el),
                disabled: !!disabled(el),
                available: popover.isVisible() && !el.closest('[hidden]'),
            }));
        const sync = () => {
            const open = popover.isVisible();
            trigger.setAttribute('aria-expanded', String(open));
            panel.setAttribute('aria-hidden', String(!open));
            context.store.set({
                open,
                disabled: !!disabled(trigger),
                value: { items: items() },
            });
        };
        const apply = (open) => {
            clearTimeout(timer);
            writing = true;
            try {
                if (open !== popover.isVisible())
                    open ? popover.show() : popover.hide();
                // Handle Escape here so a nested menu closes before its parent.
                if (open) popover._removeKeydownListener();
                else
                    host.querySelectorAll('flowbite-dropdown').forEach(
                        (child) => child.api?.setOpen(false)
                    );
            } finally {
                writing = false;
            }
            sync();
        };
        const setOpen = (open, event) => {
            clearTimeout(timer);
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (open && disabled(trigger))
                throw new Error('This popover is disabled.');
            if (change('open', open, { reason: 'set-open', event }))
                apply(open);
        };
        const focusTrigger = () => {
            restoringFocus = true;
            trigger.focus({ preventScroll: true });
            restoringFocus = false;
        };
        return {
            isOpen: () => popover.isVisible(),
            getItems: items,
            setOpen,
            sync,
            restore: apply,
            activate: (value) => {
                if (!popover.isVisible())
                    throw new Error('Open the popover first.');
                const matches = controls().filter(
                    (el) => el.dataset.popoverAction === value
                );
                if (matches.length !== 1)
                    throw new Error('Use an item value from the snapshot.');
                const el = matches[0];
                if (disabled(el) || el.closest('[hidden]'))
                    throw new Error('This item is unavailable.');
                el.click();
            },
            bind: (root) => {
                host = root;
                trigger = host.querySelector('[data-popover-toggle]');
                panel = host.querySelector(
                    'flowbite-popover-content'
                ).firstElementChild;
                const target = host.firstElementChild;
                target.setAttribute(
                    'aria-label',
                    host.getAttribute('aria-label')
                );
                trigger.setAttribute('aria-controls', panel.id);
                trigger.setAttribute('aria-describedby', panel.id);
                const interactive = !!panel.querySelector('a,button,input');
                panel.setAttribute('role', interactive ? 'dialog' : 'tooltip');
                if (interactive) {
                    trigger.setAttribute('aria-haspopup', 'dialog');
                    panel.setAttribute(
                        'aria-label',
                        host.getAttribute('aria-label')
                    );
                }
                popover = new Popover(panel, trigger, {
                    triggerType: 'none',
                    placement: host.getAttribute('placement') || 'top',
                    offset: Number(host.getAttribute('offset') ?? 10),
                    onHide: () => {
                        if (writing) return;
                        if (change('open', false, { reason: 'outside-press' }))
                            apply(false);
                        else apply(true);
                    },
                });
                const listeners = [];
                const on = (el, name, fn, capture = false) => {
                    el.addEventListener(name, fn, capture);
                    listeners.push(() =>
                        el.removeEventListener(name, fn, capture)
                    );
                };
                const inside = (el) =>
                    el instanceof Node &&
                    (trigger.contains(el) || panel.contains(el));
                const hover = host.getAttribute('trigger') !== 'click';
                if (hover) {
                    for (const el of [trigger, panel]) {
                        on(el, 'mouseenter', (event) => {
                            clearTimeout(timer);
                            if (!disabled(trigger)) setOpen(true, event);
                        });
                        on(el, 'mouseleave', (event) => {
                            clearTimeout(timer);
                            if (inside(event.relatedTarget)) return;
                            timer = setTimeout(() => {
                                if (!inside(host.ownerDocument.activeElement))
                                    setOpen(false, event);
                            }, 100);
                        });
                    }
                    on(trigger, 'focus', (event) => {
                        if (!restoringFocus && !disabled(trigger))
                            setOpen(true, event);
                    });
                    on(host, 'focusout', (event) => {
                        if (!inside(event.relatedTarget)) setOpen(false, event);
                    });
                }
                on(trigger, 'click', (event) => {
                    if (trigger.matches('a')) event.preventDefault();
                    if (disabled(trigger)) return;
                    // Focus opens hover popovers before a native click arrives.
                    setOpen(hover ? true : !popover.isVisible(), event);
                });
                on(
                    host.ownerDocument,
                    'keydown',
                    (event) => {
                        if (event.key !== 'Escape' || !popover.isVisible())
                            return;
                        const nested = [
                            ...host.querySelectorAll('flowbite-dropdown'),
                        ].find((child) => child.api?.isOpen());
                        if (nested) {
                            event.preventDefault();
                            event.stopImmediatePropagation();
                            nested.api.setOpen(false);
                            nested.firstElementChild.focus({
                                preventScroll: true,
                            });
                            return;
                        }
                        setOpen(false, event);
                        if (
                            !popover.isVisible() &&
                            inside(host.ownerDocument.activeElement)
                        )
                            focusTrigger();
                    },
                    true
                );
                on(panel, 'click', (event) => {
                    const el = event.target.closest('[data-popover-action]');
                    if (!el || !controls().includes(el)) return;
                    if (
                        disabled(el) ||
                        dispatch(
                            context,
                            'onAction',
                            {
                                value: el.dataset.popoverAction,
                                label: label(el),
                            },
                            { reason: 'item-press', event }
                        )
                    )
                        event.preventDefault();
                });
                const observer = new MutationObserver(sync);
                observer.observe(host, {
                    subtree: true,
                    attributes: true,
                    attributeFilter: [
                        'disabled',
                        'aria-disabled',
                        'hidden',
                        'data-popover-action',
                    ],
                });
                sync();
                if (host.hasAttribute('default-open')) apply(true);
                return () => {
                    clearTimeout(timer);
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    writing = true;
                    if (popover.isVisible()) popover.hide();
                    popover.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            bind: (el, part) => part.api.bind(el.closest('flowbite-popover')),
        }),
        description: slot({}),
    }),
    agent: {
        actions: ['setOpen', 'activate'],
        items: (api) => api.getItems().filter((item) => item.available),
    },
});

createParts(flowbitePopover, {
    root: {
        tag: 'flowbite-popover',
        target: (el) => el.firstElementChild,
        display: 'contents',
        api: ['isOpen', 'getItems', 'setOpen', 'activate', 'sync', 'restore'],
    },
    description: {
        tag: 'flowbite-popover-content',
        target: (el) => el.firstElementChild,
        display: 'contents',
    },
});
