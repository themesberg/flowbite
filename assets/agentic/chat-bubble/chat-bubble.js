import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteChatBubble = definePrimitive({
    name: 'flowbite-chat-bubble',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'article' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteChatBubble, {
    root: { tag: 'flowbite-chat-bubble', display: 'block' },
    description: {
        tag: 'flowbite-chat-bubble-description',
        display: 'contents',
    },
});
