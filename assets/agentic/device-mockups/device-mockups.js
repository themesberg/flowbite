import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteDeviceMockup = definePrimitive({
    name: 'flowbite-device-mockup',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'figure' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteDeviceMockup, {
    root: { tag: 'flowbite-device-mockup', display: 'block' },
    description: {
        tag: 'flowbite-device-mockup-description',
        display: 'block',
    },
});
