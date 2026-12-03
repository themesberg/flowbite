import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteCard = definePrimitive({
    name: 'flowbite-card',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'article' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteCard, {
    root: { tag: 'flowbite-card', display: 'block' },
    description: { tag: 'flowbite-card-description', display: 'contents' },
});
