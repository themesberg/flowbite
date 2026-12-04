import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteKbd = definePrimitive({
    name: 'flowbite-kbd',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({}),
        label: slot({}),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteKbd, {
    root: {
        tag: 'flowbite-kbd',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
    label: { tag: 'flowbite-kbd-label', display: 'contents' },
    description: { tag: 'flowbite-kbd-description', display: 'inline' },
});
