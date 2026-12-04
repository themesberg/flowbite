import { createFormSimulation } from './docs-agent-forms';
import { createDropdownSimulation } from './docs-agent-dropdowns';

export function createInputFieldSimulation(wrapper) {
    const dropdown = wrapper.querySelector('flowbite-dropdown')
        ? createDropdownSimulation(wrapper)
        : null;
    const fields = createFormSimulation(wrapper, {
        submitSelector: 'button[type="submit"], button[data-input-search]',
        sampleValue: (field, label) => {
            if (field.type === 'url') return 'https://flowbite.com';
            if (field.type === 'number') return '1000';
            if (field.type === 'tel') return '123-45-678';
            if (field.type === 'search') return 'Flowbite components';
            if (label === 'Website') return 'flowbite.com';
            // Use the shared form examples for names, emails, and passwords.
            return undefined;
        },
    });
    return async (signal) => {
        // The category menu starts closed and is opened before choosing an item.
        if (dropdown) await dropdown(signal);
        if (!signal.aborted) await fields(signal);
    };
}
