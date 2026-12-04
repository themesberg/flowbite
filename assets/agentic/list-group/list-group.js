import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteListGroup = definePrimitive({
    name: 'flowbite-list-group',
    state: () => ({ value: [] }),
    api: (context) => {
        let root;
        const text = (element) =>
            (element?.textContent || '').replace(/\s+/g, ' ').trim();
        const getItems = () =>
            [...(root?.querySelectorAll('[data-list-group-item]') || [])]
                .filter(
                    (item) =>
                        item.closest('flowbite-list-group') ===
                        root.parentElement
                )
                .map((item) => {
                    const current = item.getAttribute('aria-current');
                    const included = item.getAttribute(
                        'data-list-group-included'
                    );
                    return {
                        value: item.getAttribute('data-list-group-item'),
                        label:
                            item.getAttribute('aria-label') ||
                            text(
                                item.querySelector('[data-list-group-label]') ||
                                    item
                            ),
                        description: text(
                            item.querySelector('[data-list-group-description]')
                        ),
                        current:
                            current && current !== 'false' ? current : false,
                        disabled:
                            item.matches(':disabled') ||
                            item.getAttribute('aria-disabled') === 'true',
                        ...(included === null
                            ? {}
                            : { included: included === 'true' }),
                    };
                });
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
                        'aria-disabled',
                        'disabled',
                        'data-list-group-item',
                        'data-list-group-label',
                        'data-list-group-description',
                        'data-list-group-included',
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

createParts(flowbiteListGroup, {
    root: {
        tag: 'flowbite-list-group',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['getItems'],
    },
});
