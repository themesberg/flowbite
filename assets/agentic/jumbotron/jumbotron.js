import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteJumbotron = definePrimitive({
    name: 'flowbite-jumbotron',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'region' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteJumbotron, {
    root: {
        tag: 'flowbite-jumbotron',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
    description: { tag: 'flowbite-jumbotron-description', display: 'contents' },
});
