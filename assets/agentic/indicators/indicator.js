import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteIndicator = definePrimitive({
    name: 'flowbite-indicator',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({}),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteIndicator, {
    root: {
        tag: 'flowbite-indicator',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
    description: { tag: 'flowbite-indicator-description', display: 'inline' },
});
