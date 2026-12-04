import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteRating = definePrimitive({
    name: 'flowbite-rating',
    state: () => ({ value: null }),
    controlled: [],
    api: ({ store }) => {
        let root;
        const number = (element, attribute) => {
            const value = element?.getAttribute(attribute);
            return value?.trim() && Number.isFinite(Number(value))
                ? Number(value)
                : null;
        };
        const getDetails = () => ({
            score: number(root, 'data-rating-score'),
            max: number(root, 'data-rating-max'),
            reviewCount: number(root, 'data-rating-reviews'),
            text: (root?.textContent || '').replace(/\s+/g, ' ').trim(),
            breakdown: [
                ...(root?.querySelectorAll('[data-rating-detail]') || []),
            ].map((item) => ({
                label: item.getAttribute('data-rating-detail'),
                score: number(item, 'data-rating-score'),
                max: number(item, 'data-rating-max'),
                share: number(item, 'data-rating-share'),
            })),
        });
        return {
            getDetails,
            bind: (element) => {
                root = element;
                const sync = () => store.set({ value: getDetails() });
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'data-rating-score',
                        'data-rating-max',
                        'data-rating-reviews',
                        'data-rating-detail',
                        'data-rating-share',
                    ],
                });
                sync();
                return () => observer.disconnect();
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: { actions: [] },
});

createParts(flowbiteRating, {
    root: {
        tag: 'flowbite-rating',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['getDetails'],
    },
});
