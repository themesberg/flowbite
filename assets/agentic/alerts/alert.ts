import {
    createChange,
    createFocusRecovery,
    definePrimitive,
    type ChangeDetails,
} from '@ui-sdk/core';
import { createParts, wrappedButton } from '@ui-sdk/web';

type AlertOptions = {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (
        open: boolean,
        details: ChangeDetails<'close-press' | 'reset'>
    ) => void;
};

function registerAlert(tag: string, dismissible: boolean) {
    const alert = definePrimitive({
        name: tag,
        options: {
            open: 'boolean',
            defaultOpen: 'boolean',
            onOpenChange: 'callback',
        },
        controlled: ['open'],
        state: (options: AlertOptions) => ({
            open: options.open ?? options.defaultOpen ?? true,
        }),
        sync: (options) =>
            options.open === undefined ? {} : { open: options.open },
        api: (context) => {
            const change = createChange(context);
            const recovery = createFocusRecovery({
                fallback: ({ el }) => {
                    const group = el.closest<HTMLElement>('[data-alert-group]');
                    if (!group) return;
                    const alerts = Array.from(
                        group.querySelectorAll<HTMLElement>(tag)
                    );
                    const index = alerts.indexOf(el);
                    const remaining = [
                        ...alerts.slice(index + 1),
                        ...alerts.slice(0, index).reverse(),
                    ];
                    return (
                        remaining
                            .find((item) => item.getClientRects().length)
                            ?.querySelector<HTMLElement>(
                                `${tag}-dismiss button`
                            ) || group
                    );
                },
            });
            return {
                recovery,
                isOpen: () => context.store.get().open,
                dismiss: (event?: Event) => {
                    if (dismissible) {
                        change('open', false, { reason: 'close-press', event });
                    }
                },
                restore: () => change('open', true, { reason: 'reset' }),
            };
        },
        slots: (slot) => ({
            root: slot({
                role: 'alert',
                present: (state) => state.open,
                bind: (el, part) => part.api.recovery.bind(el, part),
            }),
            description: slot({}),
            dismiss: slot({
                role: 'button',
                focus: 'native',
                attrs: () => ({ type: 'button' }),
                press: ({ api }, event) => api.dismiss(event),
            }),
        }),
        agent: {
            actions: dismissible ? ['dismiss'] : [],
            shown: (state) => state.open,
        },
    });

    createParts(alert, {
        root: { tag, display: 'block', api: ['isOpen', 'dismiss', 'restore'] },
        description: { tag: `${tag}-description`, display: 'contents' },
        ...(dismissible
            ? {
                  dismiss: {
                      tag: `${tag}-dismiss`,
                      target: wrappedButton,
                      display: 'contents',
                  },
              }
            : {}),
    });
}

registerAlert('flowbite-alert', false);
registerAlert('flowbite-dismissible-alert', true);
