import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteClipboard = definePrimitive({
    name: 'flowbite-clipboard',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'group' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteClipboard, {
    root: { tag: 'flowbite-clipboard', display: 'block' },
    description: { tag: 'flowbite-clipboard-description', display: 'contents' },
});
