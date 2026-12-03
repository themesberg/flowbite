import {
    createChange,
    createFocusRecovery,
    definePrimitive,
    type ChangeDetails,
} from '@ui-sdk/core';
import { createParts, wrappedButton } from '@ui-sdk/web';

type BadgeOptions = {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (
        open: boolean,
        details: ChangeDetails<'remove-press' | 'reset'>
    ) => void;
};

function registerBadge(tag: string, dismissible: boolean) {
    const badge = definePrimitive({
        name: tag,
        options: {
            open: 'boolean',
            defaultOpen: 'boolean',
            onOpenChange: 'callback',
        },
        controlled: ['open'],
        state: (options: BadgeOptions) => ({
            open: options.open ?? options.defaultOpen ?? true,
        }),
        sync: (options) =>
            options.open === undefined ? {} : { open: options.open },
        api: (context) => {
            const change = createChange(context);
            const recovery = createFocusRecovery({
                fallback: ({ el }) => {
                    const group = el.closest<HTMLElement>('[data-badge-group]');
                    if (!group) return;
                    const badges = Array.from(
                        group.querySelectorAll<HTMLElement>(tag)
                    );
                    const index = badges.indexOf(el);
                    const remaining = [
                        ...badges.slice(index + 1),
                        ...badges.slice(0, index).reverse(),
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
                    if (dismissible && context.store.get().open) {
                        change('open', false, {
                            reason: 'remove-press',
                            event,
                        });
                    }
                },
                restore: () => change('open', true, { reason: 'reset' }),
            };
        },
        slots: (slot) => ({
            root: slot({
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

    createParts(badge, {
        root: { tag, display: 'inline', api: ['isOpen', 'dismiss', 'restore'] },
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
    return badge;
}

export const flowbiteBadge = registerBadge('flowbite-badge', false);
export const flowbiteDismissibleBadge = registerBadge(
    'flowbite-dismissible-badge',
    true
);
