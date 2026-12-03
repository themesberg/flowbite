import {
    createChange,
    createFocusRecovery,
    definePrimitive,
    type ChangeDetails,
} from '@ui-sdk/core';
import { createParts, wrappedButton } from '@ui-sdk/web';

type BannerOptions = {
    open?: boolean;
    defaultOpen?: boolean;
    onOpenChange?: (
        open: boolean,
        details: ChangeDetails<'close-press' | 'reset'>
    ) => void;
};

export const flowbiteBanner = definePrimitive({
    name: 'flowbite-banner',
    options: {
        open: 'boolean',
        defaultOpen: 'boolean',
        onOpenChange: 'callback',
    },
    controlled: ['open'],
    state: (options: BannerOptions) => ({
        open: options.open ?? options.defaultOpen ?? true,
    }),
    sync: (options) =>
        options.open === undefined ? {} : { open: options.open },
    api: (context) => {
        const change = createChange(context);
        const recovery = createFocusRecovery({
            fallback: ({ el }) => {
                const target = el.getAttribute('data-focus-return');
                return target ? el.ownerDocument.getElementById(target) : null;
            },
        });
        return {
            recovery,
            isOpen: () => context.store.get().open,
            dismiss: (event?: Event) => {
                if (context.store.get().open) {
                    change('open', false, { reason: 'close-press', event });
                }
            },
            restore: () => change('open', true, { reason: 'reset' }),
        };
    },
    slots: (slot) => ({
        root: slot({
            role: 'region',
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
        actions: ['dismiss'],
        shown: (state) => state.open,
    },
});

createParts(flowbiteBanner, {
    root: {
        tag: 'flowbite-banner',
        display: 'block',
        api: ['isOpen', 'dismiss', 'restore'],
    },
    description: { tag: 'flowbite-banner-description', display: 'contents' },
    dismiss: {
        tag: 'flowbite-banner-dismiss',
        target: wrappedButton,
        display: 'contents',
    },
});
