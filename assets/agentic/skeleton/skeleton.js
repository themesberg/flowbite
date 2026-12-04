import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteSkeleton = definePrimitive({
    name: 'flowbite-skeleton',
    state: () => ({ value: null }),
    controlled: [],
    api: ({ store }) => ({
        bind: (element) => {
            const sync = () =>
                store.set({
                    value: {
                        loading: true,
                        message: (
                            element.querySelector('[data-skeleton-message]')
                                ?.textContent || 'Loading...'
                        )
                            .replace(/\s+/g, ' ')
                            .trim(),
                    },
                });
            const observer = new MutationObserver(sync);
            observer.observe(element, {
                subtree: true,
                childList: true,
                characterData: true,
                attributes: true,
                attributeFilter: ['data-skeleton-message'],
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

createParts(flowbiteSkeleton, {
    root: {
        tag: 'flowbite-skeleton',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
});
