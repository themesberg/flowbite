import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteGalleryImage = definePrimitive({
    name: 'flowbite-gallery-image',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({ root: slot({ role: 'img' }) }),
    agent: { actions: [] },
});

createParts(flowbiteGalleryImage, {
    root: {
        tag: 'flowbite-gallery-image',
        display: 'contents',
        target: (element) => element.firstElementChild,
    },
});
