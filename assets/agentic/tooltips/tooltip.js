import { createChange, definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Tooltip } from 'flowbite';

// Retain Flowbite's positioning, arrow styles, and opacity transitions.
export const flowbiteTooltip = definePrimitive({
    name: 'flowbite-tooltip',
    options: { onOpenChange: 'callback' },
    state: () => ({ open: false, value: {}, disabled: false }),
    api: (context) => {
        const change = createChange(context);
        let host, trigger, panel, tooltip;
        const disabled = () =>
            trigger.disabled ||
            trigger.getAttribute('aria-disabled') === 'true';
        const sync = () => {
            if (disabled() && tooltip.isVisible()) {
                apply(false);
                return;
            }
            const open = tooltip.isVisible();
            panel.setAttribute('aria-hidden', String(!open));
            context.store.set({
                open,
                disabled: !!disabled(),
                value: {
                    text: panel.textContent.replace(/\s+/g, ' ').trim(),
                    placement:
                        panel.getAttribute('data-popper-placement') ||
                        host.getAttribute('placement') ||
                        'top',
                    trigger: host.getAttribute('trigger') || 'hover',
                },
            });
        };
        const apply = (open) => {
            if (open !== tooltip.isVisible())
                open ? tooltip.show() : tooltip.hide();
            // Handle these events here so openchange can identify their source
            // and cancel the change before Flowbite updates the visible panel.
            if (open) {
                tooltip._removeKeydownListener();
                tooltip._removeClickOutsideListener();
            }
            sync();
        };
        const setOpen = (open, event, reason = 'set-open') => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (open && disabled())
                throw new Error('This tooltip is disabled.');
            if (open === tooltip.isVisible()) return;
            if (change('open', open, { reason, event })) apply(open);
        };
        return {
            isOpen: () => tooltip.isVisible(),
            setOpen,
            restore: apply,
            sync,
            bind: (element) => {
                trigger = element;
                host = trigger.closest('flowbite-tooltip');
                panel = host.querySelector('flowbite-tooltip-content');
                const description = new Set(
                    (trigger.getAttribute('aria-describedby') || '')
                        .split(/\s+/)
                        .filter(Boolean)
                );
                description.add(panel.id);
                trigger.setAttribute(
                    'aria-describedby',
                    [...description].join(' ')
                );
                if (host.hasAttribute('aria-label'))
                    trigger.setAttribute(
                        'aria-label',
                        host.getAttribute('aria-label')
                    );
                tooltip = new Tooltip(panel, trigger, {
                    triggerType: 'none',
                    placement: host.getAttribute('placement') || 'top',
                });
                const listeners = [];
                const on = (el, name, listener, capture = false) => {
                    el.addEventListener(name, listener, capture);
                    listeners.push(() =>
                        el.removeEventListener(name, listener, capture)
                    );
                };
                const show = (event) => {
                    if (!disabled())
                        setOpen(
                            true,
                            event,
                            event.type === 'focus' ? 'focus' : 'trigger'
                        );
                };
                const inside = (target) =>
                    target instanceof Node &&
                    (trigger.contains(target) || panel.contains(target));
                // A focused trigger shows its description for both trigger modes.
                on(trigger, 'focus', show);
                on(trigger, 'blur', (event) => setOpen(false, event, 'blur'));
                if (host.getAttribute('trigger') === 'click') {
                    on(trigger, 'click', show);
                } else {
                    on(trigger, 'mouseenter', show);
                    on(trigger, 'mouseleave', (event) => {
                        if (
                            !inside(event.relatedTarget) &&
                            host.ownerDocument.activeElement !== trigger
                        )
                            setOpen(false, event, 'pointer-leave');
                    });
                    on(panel, 'mouseenter', show);
                    on(panel, 'mouseleave', (event) => {
                        if (
                            !inside(event.relatedTarget) &&
                            host.ownerDocument.activeElement !== trigger
                        )
                            setOpen(false, event, 'pointer-leave');
                    });
                }
                on(
                    host.ownerDocument,
                    'keydown',
                    (event) => {
                        if (event.key === 'Escape' && tooltip.isVisible())
                            setOpen(false, event, 'escape-key');
                    },
                    true
                );
                on(
                    host.ownerDocument,
                    'click',
                    (event) => {
                        if (tooltip.isVisible() && !inside(event.target))
                            setOpen(false, event, 'outside-press');
                    },
                    true
                );
                const observer = new MutationObserver(sync);
                observer.observe(host, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'disabled',
                        'aria-disabled',
                        'data-popper-placement',
                    ],
                });
                sync();
                if (host.hasAttribute('default-open') && !disabled())
                    apply(true);
                return () => {
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    if (tooltip.isVisible()) tooltip.hide();
                    tooltip.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
        description: slot({}),
    }),
    agent: { actions: ['setOpen'] },
});

createParts(flowbiteTooltip, {
    root: {
        tag: 'flowbite-tooltip',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['isOpen', 'setOpen', 'restore', 'sync'],
    },
    // Keep the content immediately after its trigger: Flowbite's light arrow
    // styles depend on the adjacent sibling selector and the original classes.
    description: { tag: 'flowbite-tooltip-content', display: 'block' },
});
