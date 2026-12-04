import { createChange, definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Dial, Tooltip } from 'flowbite';

export const flowbiteSpeedDial = definePrimitive({
    name: 'flowbite-speed-dial',
    options: { onOpenChange: 'callback', onAction: 'callback' },
    state: () => ({ open: false, disabled: false, value: { items: [] } }),
    api: (context) => {
        const change = createChange(context);
        let root, trigger, panel, dial, timer;
        let restoringFocus = false;
        const tooltips = new Map();
        const disabled = (el) =>
            el.disabled || el.getAttribute('aria-disabled') === 'true';
        const controls = () => [
            ...panel.querySelectorAll('[data-speed-dial-action]'),
        ];
        const visible = (el) =>
            !el.closest('[hidden],[inert],.hidden') &&
            el.getClientRects().length > 0 &&
            getComputedStyle(el).visibility !== 'hidden';
        const label = (el) =>
            el.getAttribute('aria-label') ||
            el.textContent.replace(/\s+/g, ' ').trim();
        const items = () =>
            controls().map((el) => ({
                value: el.dataset.speedDialAction,
                label: label(el),
                disabled: !!disabled(el),
                available: dial.isVisible() && visible(el),
            }));
        const sync = () => {
            const open = dial.isVisible();
            panel.setAttribute('aria-hidden', String(!open));
            context.store.set({
                open,
                disabled: !!disabled(trigger),
                value: { items: items() },
            });
        };
        const hideTooltips = () =>
            tooltips.forEach((tooltip) => {
                if (tooltip.isVisible()) tooltip.hide();
            });
        const apply = (open) => {
            clearTimeout(timer);
            if (!open) hideTooltips();
            if (dial.isVisible() !== open) open ? dial.show() : dial.hide();
            sync();
        };
        const focusTrigger = () => {
            restoringFocus = true;
            trigger.focus({ preventScroll: true });
            restoringFocus = false;
        };
        const setOpen = (open, event) => {
            clearTimeout(timer);
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (open && disabled(trigger))
                throw new Error('This speed dial is disabled.');
            if (change('open', open, { reason: 'set-open', event })) {
                const returnFocus =
                    !open && panel.contains(root.ownerDocument.activeElement);
                apply(open);
                if (returnFocus) focusTrigger();
            }
        };
        return {
            isOpen: () => dial.isVisible(),
            getItems: items,
            setOpen,
            getState: () => ({
                open: dial.isVisible(),
                tooltip: [...tooltips].find(([, tooltip]) =>
                    tooltip.isVisible()
                )?.[0],
            }),
            restore: (state) => {
                hideTooltips();
                apply(state.open);
                if (state.open && state.tooltip)
                    tooltips.get(state.tooltip)?.show();
            },
            activate: (value) => {
                if (!dial.isVisible())
                    throw new Error('Open the speed dial first.');
                const matches = controls().filter(
                    (el) => el.dataset.speedDialAction === value
                );
                if (matches.length !== 1)
                    throw new Error(
                        'Use a unique item value from the snapshot.'
                    );
                const el = matches[0];
                if (disabled(trigger) || disabled(el) || !visible(el))
                    throw new Error('This item is unavailable.');
                el.focus({ preventScroll: true });
                el.click();
            },
            bind: (element) => {
                root = element;
                trigger = root.querySelector('[data-speed-dial-toggle]');
                panel = [...root.querySelectorAll('[id]')].find(
                    (el) => el.id === trigger.dataset.speedDialToggle
                );
                trigger.setAttribute('aria-controls', panel.id);
                trigger.setAttribute('aria-expanded', 'false');
                dial = new Dial(root, trigger, panel, { triggerType: 'none' });
                const listeners = [];
                const on = (el, name, fn, capture = false) => {
                    el.addEventListener(name, fn, capture);
                    listeners.push(() =>
                        el.removeEventListener(name, fn, capture)
                    );
                };
                for (const control of controls()) {
                    const target = [
                        ...root.querySelectorAll('[role="tooltip"]'),
                    ].find((el) => el.id === control.dataset.speedDialTooltip);
                    if (!target) continue;
                    control.setAttribute('aria-describedby', target.id);
                    tooltips.set(
                        control.dataset.speedDialAction,
                        new Tooltip(target, control, {
                            placement:
                                control.getAttribute(
                                    'data-tooltip-placement'
                                ) || 'top',
                            triggerType: 'hover',
                        })
                    );
                }
                const inside = (el) => el instanceof Node && root.contains(el);
                const hover = trigger.dataset.speedDialTrigger !== 'click';
                if (hover) {
                    on(root, 'mouseenter', (event) => {
                        clearTimeout(timer);
                        if (!disabled(trigger)) setOpen(true, event);
                    });
                    on(root, 'mouseleave', (event) => {
                        clearTimeout(timer);
                        timer = setTimeout(() => {
                            if (!inside(root.ownerDocument.activeElement))
                                setOpen(false, event);
                        }, 100);
                    });
                    on(trigger, 'focus', (event) => {
                        if (!restoringFocus && !disabled(trigger))
                            setOpen(true, event);
                    });
                }
                on(trigger, 'click', (event) => {
                    if (!disabled(trigger))
                        setOpen(hover ? true : !dial.isVisible(), event);
                });
                on(root, 'focusout', (event) => {
                    if (!inside(event.relatedTarget)) setOpen(false, event);
                });
                on(root.ownerDocument, 'pointerdown', (event) => {
                    if (dial.isVisible() && !inside(event.target))
                        setOpen(false, event);
                });
                on(
                    root.ownerDocument,
                    'keydown',
                    (event) => {
                        if (event.key === 'Escape' && dial.isVisible()) {
                            event.preventDefault();
                            const returnFocus = inside(
                                root.ownerDocument.activeElement
                            );
                            setOpen(false, event);
                            if (!dial.isVisible() && returnFocus)
                                focusTrigger();
                        }
                    },
                    true
                );
                on(root, 'keydown', (event) => {
                    const horizontal =
                        getComputedStyle(panel).flexDirection === 'row';
                    const rtl = getComputedStyle(root).direction === 'rtl';
                    const forward = horizontal
                        ? rtl
                            ? 'ArrowLeft'
                            : 'ArrowRight'
                        : 'ArrowDown';
                    const backward = horizontal
                        ? rtl
                            ? 'ArrowRight'
                            : 'ArrowLeft'
                        : 'ArrowUp';
                    if (![forward, backward, 'Home', 'End'].includes(event.key))
                        return;
                    event.preventDefault();
                    if (!dial.isVisible()) setOpen(true, event);
                    if (!dial.isVisible()) return;
                    const enabled = controls().filter(
                        (el) => !disabled(el) && visible(el)
                    );
                    if (!enabled.length) return;
                    const current = enabled.indexOf(
                        root.ownerDocument.activeElement
                    );
                    const index =
                        event.key === 'Home'
                            ? 0
                            : event.key === 'End'
                            ? enabled.length - 1
                            : current === -1
                            ? event.key === backward
                                ? enabled.length - 1
                                : 0
                            : (current +
                                  (event.key === forward ? 1 : -1) +
                                  enabled.length) %
                              enabled.length;
                    enabled[index].focus({ preventScroll: true });
                });
                // Capture before the native control's handlers so preventDefault
                // on the SDK action can cancel application work and navigation.
                on(
                    panel,
                    'click',
                    (event) => {
                        const el = event.target.closest(
                            '[data-speed-dial-action]'
                        );
                        if (!el || !panel.contains(el)) return;
                        if (
                            !dial.isVisible() ||
                            disabled(trigger) ||
                            disabled(el) ||
                            !visible(el) ||
                            dispatch(
                                context,
                                'onAction',
                                {
                                    value: el.dataset.speedDialAction,
                                    label: label(el),
                                },
                                { reason: 'item-press', event }
                            )
                        ) {
                            event.preventDefault();
                            event.stopImmediatePropagation();
                        }
                    },
                    true
                );
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'disabled',
                        'aria-disabled',
                        'hidden',
                        'class',
                        'style',
                        'data-speed-dial-action',
                        'aria-label',
                    ],
                });
                apply(false);
                return () => {
                    clearTimeout(timer);
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    hideTooltips();
                    tooltips.forEach((tooltip) =>
                        tooltip.destroyAndRemoveInstance()
                    );
                    tooltips.clear();
                    dial.hide();
                    dial.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: {
        actions: ['setOpen', 'activate'],
        items: (api) => api.getItems().filter((item) => item.available),
    },
});

createParts(flowbiteSpeedDial, {
    root: {
        tag: 'flowbite-speed-dial',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: [
            'isOpen',
            'getItems',
            'setOpen',
            'activate',
            'getState',
            'restore',
        ],
    },
});
