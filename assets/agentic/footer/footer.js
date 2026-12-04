import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteFooter = definePrimitive({
    name: 'flowbite-footer',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'contentinfo' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteFooter, {
    root: {
        tag: 'flowbite-footer',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
    description: { tag: 'flowbite-footer-description', display: 'contents' },
});
