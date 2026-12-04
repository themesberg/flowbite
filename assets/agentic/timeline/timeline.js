import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteTimeline = definePrimitive({
    name: 'flowbite-timeline',
    state: () => ({ value: [], readOnly: true }),
    api: (context) => {
        let root;
        const text = (element) =>
            (element?.textContent || '').replace(/\s+/g, ' ').trim();
        const owns = (element) =>
            element.closest('flowbite-timeline') === root.parentElement;
        const shown = (element) =>
            !element.closest('[hidden], [aria-hidden="true"], .hidden');
        const getItems = () => {
            if (!root) return [];
            const groupDate = [
                ...root.querySelectorAll('[data-timeline-date]'),
            ].find(
                (element) =>
                    owns(element) && !element.closest('[data-timeline-item]')
            );
            return [...root.querySelectorAll('[data-timeline-item]')]
                .filter((item) => owns(item) && shown(item))
                .map((item) => {
                    const date =
                        item.querySelector('[data-timeline-date]') || groupDate;
                    return {
                        value: item.getAttribute('data-timeline-item'),
                        label: text(
                            item.querySelector('[data-timeline-title]')
                        ),
                        date: text(date),
                        dateTime: date?.getAttribute('datetime') || null,
                        description: text(
                            item.querySelector('[data-timeline-description]')
                        ),
                        tags: [...item.querySelectorAll('[data-timeline-tag]')]
                            .filter(shown)
                            .map(text),
                    };
                });
        };
        const sync = () => context.store.set({ value: getItems() });
        return {
            getItems,
            bind: (element) => {
                root = element;
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'datetime',
                        'hidden',
                        'aria-hidden',
                        'class',
                        'data-timeline-item',
                        'data-timeline-title',
                        'data-timeline-date',
                        'data-timeline-description',
                        'data-timeline-tag',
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
    agent: { actions: [], items: (api) => api.getItems() },
});

createParts(flowbiteTimeline, {
    root: {
        tag: 'flowbite-timeline',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['getItems'],
    },
});
