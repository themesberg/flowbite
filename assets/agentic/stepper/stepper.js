import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteStepper = definePrimitive({
    name: 'flowbite-stepper',
    state: () => ({ value: [] }),
    api: (context) => {
        let root;
        const text = (element) =>
            (element?.textContent || '').replace(/\s+/g, ' ').trim();
        const getItems = () =>
            [...(root?.children || [])]
                .filter(
                    (item) =>
                        item.matches('li[data-stepper-item]') &&
                        !item.matches('[hidden], [aria-hidden="true"]')
                )
                .map((item) => ({
                    value: item.getAttribute('data-stepper-item'),
                    label:
                        item.getAttribute('aria-label') ||
                        text(
                            item.querySelector('[data-stepper-label]') || item
                        ),
                    description: text(
                        item.querySelector('[data-stepper-description]')
                    ),
                    status:
                        item.getAttribute('aria-current') === 'step'
                            ? 'current'
                            : item.getAttribute('data-stepper-state') ===
                              'completed'
                            ? 'completed'
                            : 'pending',
                }));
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
                        'aria-label',
                        'aria-current',
                        'aria-hidden',
                        'hidden',
                        'data-stepper-item',
                        'data-stepper-state',
                        'data-stepper-label',
                        'data-stepper-description',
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

createParts(flowbiteStepper, {
    root: {
        tag: 'flowbite-stepper',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['getItems'],
    },
});
