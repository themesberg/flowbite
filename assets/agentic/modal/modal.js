import { createChange, definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Modal } from 'flowbite';

// Reuse Flowbite's modal markup, placement, backdrop, and sizing. UI SDK
// exposes the same instance to agents and owns the interaction listeners.
export const flowbiteModal = definePrimitive({
    name: 'flowbite-modal',
    options: { onOpenChange: 'callback', onAction: 'callback' },
    state: () => ({ open: false, value: [] }),
    api: (context) => {
        const change = createChange(context);
        let host, trigger, panel, modal, returnFocus;
        let writing = false;
        const controls = () => [
            ...panel.querySelectorAll('[data-modal-action]'),
        ];
        const disabled = (el) =>
            el.matches(':disabled') ||
            el.getAttribute('aria-disabled') === 'true';
        const getItems = () =>
            controls().map((el) => ({
                value: el.dataset.modalAction,
                label:
                    el.getAttribute('aria-label') ||
                    el.textContent.replace(/\s+/g, ' ').trim(),
                disabled: disabled(el),
                closes: el.hasAttribute('data-modal-close'),
                href: el.getAttribute('href'),
            }));
        const sync = () => {
            trigger.setAttribute('aria-expanded', String(modal.isVisible()));
            context.store.set({ open: modal.isVisible(), value: getItems() });
        };
        const apply = (open, focus = true) => {
            const previous = modal.isVisible();
            if (open && !previous)
                returnFocus = panel.ownerDocument.activeElement;
            writing = true;
            try {
                if (open !== previous) open ? modal.show() : modal.hide();
            } finally {
                writing = false;
            }
            sync();
            if (focus && previous !== open) {
                if (open) panel.focus({ preventScroll: true });
                else
                    (returnFocus?.isConnected ? returnFocus : trigger).focus({
                        preventScroll: true,
                    });
            }
        };
        const setOpen = (open, event) => {
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (open && disabled(trigger))
                throw new Error('This modal is disabled.');
            if (change('open', open, { reason: 'set-open', event }))
                apply(open);
        };
        return {
            isOpen: () => modal.isVisible(),
            getItems,
            setOpen,
            activate: (value) => {
                if (!modal.isVisible())
                    throw new Error('Open the modal first.');
                const matches = controls().filter(
                    (el) => el.dataset.modalAction === value
                );
                if (matches.length !== 1)
                    throw new Error(
                        'Choose a unique action value from the snapshot.'
                    );
                const el = matches[0];
                if (disabled(el) || !el.getClientRects().length)
                    throw new Error('This action is unavailable.');
                el.click();
            },
            // Preview restoration does not move focus or emit application actions.
            restore: (open) => apply(open, false),
            bind: (root) => {
                host = root;
                trigger = host.firstElementChild;
                panel = host.querySelector(
                    'flowbite-modal-content'
                ).firstElementChild;
                trigger.setAttribute('aria-controls', panel.id);
                trigger.setAttribute('aria-haspopup', 'dialog');
                trigger.setAttribute(
                    'aria-label',
                    host.getAttribute('aria-label')
                );
                const heading = panel.querySelector('h3');
                heading.id ||= `${panel.id}-title`;
                panel.setAttribute('aria-labelledby', heading.id);
                const externalChange = (open) => {
                    if (writing) return;
                    if (!change('open', open, { reason: 'imperative' }))
                        apply(!open);
                    else sync();
                };
                modal = new Modal(panel, {
                    placement: host.getAttribute('placement') || 'center',
                    // This adapter handles dismissal so openchange can cancel it.
                    closable: false,
                    onShow: () => externalChange(true),
                    onHide: () => externalChange(false),
                });
                const listeners = [];
                const on = (el, name, fn) => {
                    el.addEventListener(name, fn);
                    listeners.push(() => el.removeEventListener(name, fn));
                };
                on(trigger, 'click', (event) =>
                    setOpen(!modal.isVisible(), event)
                );
                on(panel, 'click', (event) => {
                    if (event.target === panel) {
                        if (!host.hasAttribute('static-backdrop'))
                            setOpen(false, event);
                        return;
                    }
                    const el = event.target.closest('[data-modal-action]');
                    if (!el || !panel.contains(el)) return;
                    const item = getItems().find(
                        (item) => item.value === el.dataset.modalAction
                    );
                    if (
                        disabled(el) ||
                        dispatch(context, 'onAction', item, {
                            reason: 'control-press',
                            event,
                        })
                    ) {
                        event.preventDefault();
                        return;
                    }
                    if (item.closes) setOpen(false, event);
                });
                on(panel.ownerDocument, 'keydown', (event) => {
                    if (!modal.isVisible()) return;
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        setOpen(false, event);
                    } else if (event.key === 'Tab') {
                        const focusable = [
                            ...panel.querySelectorAll(
                                'a[href], button, input, select, textarea, [tabindex]'
                            ),
                        ].filter(
                            (el) =>
                                !disabled(el) &&
                                el.tabIndex >= 0 &&
                                el.getClientRects().length
                        );
                        const active = panel.ownerDocument.activeElement;
                        const first = focusable[0],
                            last = focusable.at(-1);
                        if (!first) {
                            event.preventDefault();
                            panel.focus({ preventScroll: true });
                        } else if (
                            event.shiftKey &&
                            (active === first || !focusable.includes(active))
                        ) {
                            event.preventDefault();
                            last.focus({ preventScroll: true });
                        } else if (
                            !event.shiftKey &&
                            (active === last || !focusable.includes(active))
                        ) {
                            event.preventDefault();
                            first.focus({ preventScroll: true });
                        }
                    }
                });
                sync();
                if (host.hasAttribute('default-open')) apply(true);
                const observer = new MutationObserver(sync);
                observer.observe(panel, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'disabled',
                        'aria-disabled',
                        'aria-label',
                        'href',
                        'data-modal-action',
                    ],
                });
                return () => {
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    writing = true;
                    if (modal.isVisible()) modal.hide();
                    modal.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            bind: (el, part) => part.api.bind(el.closest('flowbite-modal')),
        }),
        description: slot({}),
    }),
    agent: { actions: ['setOpen', 'activate'], items: (api) => api.getItems() },
});

createParts(flowbiteModal, {
    root: {
        tag: 'flowbite-modal',
        display: 'contents',
        target: (el) => el.firstElementChild,
        api: ['isOpen', 'getItems', 'setOpen', 'activate', 'restore'],
    },
    description: {
        tag: 'flowbite-modal-content',
        display: 'contents',
        target: (el) => el.firstElementChild,
    },
});
