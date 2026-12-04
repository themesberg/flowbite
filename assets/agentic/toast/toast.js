import {
    createChange,
    createFocusRecovery,
    definePrimitive,
    dispatch,
} from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteToast = definePrimitive({
    name: 'flowbite-toast',
    options: {
        open: 'boolean',
        defaultOpen: 'boolean',
        dismissible: 'boolean',
        actionable: 'boolean',
        onOpenChange: 'callback',
        onAction: 'callback',
    },
    controlled: ['open'],
    state: (options) => ({
        open: options.open ?? options.defaultOpen ?? true,
        value: {},
        readOnly: !options.dismissible && !options.actionable,
    }),
    sync: (options) =>
        options.open === undefined ? {} : { open: options.open },
    api: (context) => {
        let root;
        const options = context.options();
        const change = createChange(context);
        const text = (element) =>
            (element?.textContent || '').replace(/\s+/g, ' ').trim();
        const owned = (selector) =>
            [...(root?.querySelectorAll(selector) || [])].filter(
                (element) => element.closest('flowbite-toast') === root
            );
        const available = (element) =>
            context.store.get().open &&
            !element.matches(':disabled, [aria-disabled="true"]') &&
            !element.closest('[hidden], [aria-hidden="true"], .hidden');
        const controls = () =>
            owned('[data-toast-action], [data-toast-dismiss]');
        const actions = () =>
            controls().map((element) => ({
                value:
                    element.dataset.toastAction || element.dataset.toastDismiss,
                label: element.getAttribute('aria-label') || text(element),
                dismiss: element.hasAttribute('data-toast-dismiss'),
                href: element.getAttribute('href'),
                disabled: !available(element),
            }));
        const recovery = createFocusRecovery({
            fallback: ({ el }) => {
                const group = el.parentElement;
                const toasts = [...group.querySelectorAll('flowbite-toast')];
                const index = toasts.indexOf(el);
                const next = [
                    ...toasts.slice(index + 1),
                    ...toasts.slice(0, index).reverse(),
                ].find(
                    (toast) =>
                        toast !== el &&
                        toast.api?.isOpen() &&
                        toast.getClientRects().length
                );
                return (
                    next?.querySelector('button:not(:disabled), a[href]') ||
                    el.ownerDocument.getElementById(
                        el.getAttribute('data-focus-return')
                    )
                );
            },
        });
        const sync = () => {
            const copy = root.cloneNode(true);
            copy.querySelectorAll(
                'button, a, svg, .sr-only, [hidden], [aria-hidden="true"]'
            ).forEach((el) => el.remove());
            const progress = root.querySelector('[data-toast-progress]');
            context.store.set({
                value: {
                    message: text(copy),
                    actions: actions(),
                    progress: progress
                        ? {
                              value: Number(
                                  progress.getAttribute('aria-valuenow')
                              ),
                              min: Number(
                                  progress.getAttribute('aria-valuemin')
                              ),
                              max: Number(
                                  progress.getAttribute('aria-valuemax')
                              ),
                              label: progress.getAttribute('aria-label'),
                          }
                        : null,
                },
            });
        };
        return {
            isOpen: () => context.store.get().open,
            restore: () => change('open', true, { reason: 'reset' }),
            sync,
            ...(options.dismissible
                ? {
                      dismiss: () => {
                          const button = owned('[data-toast-dismiss]').find(
                              available
                          );
                          if (!button)
                              throw new Error(
                                  'Choose an open toast with an enabled dismiss button.'
                              );
                          button.click();
                      },
                  }
                : {}),
            ...(options.actionable
                ? {
                      activate: (id) => {
                          const matches = owned('[data-toast-action]').filter(
                              (el) => el.dataset.toastAction === id
                          );
                          if (matches.length !== 1 || !available(matches[0]))
                              throw new Error(
                                  'Choose an enabled action ID from the toast snapshot.'
                              );
                          matches[0].click();
                      },
                  }
                : {}),
            bind: (element, part) => {
                root = element;
                const releaseFocus = recovery.bind(root, part);
                const onClick = (event) => {
                    const control = event.target.closest(
                        '[data-toast-action], [data-toast-dismiss]'
                    );
                    if (
                        !control ||
                        control.closest('flowbite-toast') !== root ||
                        event.defaultPrevented
                    )
                        return;
                    if (!available(control)) {
                        event.preventDefault();
                        return;
                    }
                    if (
                        control.hasAttribute('data-toast-dismiss') &&
                        options.dismissible
                    ) {
                        event.preventDefault();
                        change('open', false, { reason: 'close-press', event });
                    } else if (
                        options.actionable &&
                        control.hasAttribute('data-toast-action')
                    ) {
                        const action = actions().find(
                            (item) => item.value === control.dataset.toastAction
                        );
                        if (
                            dispatch(context, 'onAction', action, {
                                reason: 'press',
                                event,
                            })
                        )
                            event.preventDefault();
                    }
                };
                root.addEventListener('click', onClick);
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'aria-label',
                        'aria-valuenow',
                        'aria-valuemin',
                        'aria-valuemax',
                        'disabled',
                        'aria-disabled',
                        'hidden',
                        'aria-hidden',
                        'class',
                        'href',
                        'data-toast-action',
                        'data-toast-dismiss',
                    ],
                });
                sync();
                return () => {
                    observer.disconnect();
                    root.removeEventListener('click', onClick);
                    releaseFocus?.();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            role: 'alert',
            present: (state) => state.open,
            bind: (element, part) => part.api.bind(element, part),
        }),
    }),
    agent: { actions: ['dismiss', 'activate'], shown: (state) => state.open },
});

createParts(flowbiteToast, {
    root: {
        tag: 'flowbite-toast',
        display: 'block',
        api: ['isOpen', 'dismiss', 'activate', 'restore', 'sync'],
    },
});
