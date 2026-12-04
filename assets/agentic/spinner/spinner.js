import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteSpinner = definePrimitive({
    name: 'flowbite-spinner',
    // Keep loading buttons read-only too; the agent bridge otherwise infers
    // a press action from a native button even when actions is empty.
    state: () => ({ value: null, readOnly: true }),
    controlled: [],
    api: ({ store }) => ({
        bind: (element) => {
            const sync = () => {
                const message = element.matches('[data-spinner-message]')
                    ? element
                    : element.querySelector('[data-spinner-message]');
                store.set({
                    value: {
                        loading: true,
                        message: (message?.textContent || 'Loading...')
                            .replace(/\s+/g, ' ')
                            .trim(),
                    },
                });
            };
            const observer = new MutationObserver(sync);
            observer.observe(element, {
                subtree: true,
                childList: true,
                characterData: true,
                attributes: true,
                attributeFilter: ['data-spinner-message'],
            });
            sync();
            return () => observer.disconnect();
        },
    }),
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: { actions: [] },
});

createParts(flowbiteSpinner, {
    root: {
        tag: 'flowbite-spinner',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
});
