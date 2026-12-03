import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteBreadcrumb = definePrimitive({
    name: 'flowbite-breadcrumb',
    state: () => ({}),
    api: () => ({}),
    slots: (slot) => ({
        root: slot({ role: 'navigation' }),
        description: slot({}),
    }),
    agent: { actions: [] },
});

createParts(flowbiteBreadcrumb, {
    root: { tag: 'flowbite-breadcrumb', display: 'block' },
    description: {
        tag: 'flowbite-breadcrumb-description',
        display: 'block',
    },
});
