import '@ui-sdk/web/tabs';
import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

// Text in the selected panel is readable alongside its interactive controls.
export const flowbiteTabContent = definePrimitive({
    name: 'flowbite-tab-content',
    state: () => ({ value: '', readOnly: true }),
    api: ({ store }) => ({
        bind: (element) => {
            const sync = () =>
                store.set({
                    value: element.textContent.replace(/\s+/g, ' ').trim(),
                });
            const observer = new MutationObserver(sync);
            observer.observe(element, {
                childList: true,
                subtree: true,
                characterData: true,
            });
            sync();
            return () => observer.disconnect();
        },
    }),
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: { actions: [] },
});

createParts(flowbiteTabContent, {
    root: { tag: 'flowbite-tab-content', display: 'block' },
});

// Keep Flowbite's active classes and the mobile selector on the SDK's state.
export function connectFlowbiteTabs(tabs) {
    const active = (tabs.dataset.activeClasses || '')
        .split(' ')
        .filter(Boolean);
    const inactive = (tabs.dataset.inactiveClasses || '')
        .split(' ')
        .filter(Boolean);
    const parts = [...tabs.querySelectorAll('ui-tabs-tab')];
    const select = tabs.querySelector('[data-tab-select]');
    const routes = tabs.hasAttribute('data-route-tabs');
    let connected = true;
    const sync = () => {
        if (!connected) return;
        const value = tabs.api.getValue();
        parts.forEach((part) => {
            if (part.hasAttribute('disabled')) return;
            const control = part.querySelector('button, a');
            const selected = part.getAttribute('value') === value;
            control.classList.remove(...active, ...inactive);
            control.classList.add(...(selected ? active : inactive));
            if (routes && selected)
                control.setAttribute('aria-current', 'page');
            else control.removeAttribute('aria-current');
            const icon = control.querySelector('[data-tab-icon]');
            if (icon) {
                icon.classList.toggle('text-fg-brand', selected);
                icon.classList.toggle('text-body', !selected);
                icon.classList.toggle('group-hover:text-fg-brand', !selected);
            }
        });
        if (select) select.value = value;
    };
    const navigate = (value) => {
        if (!connected || !routes || tabs.api.getValue() !== value) return;
        const part = parts.find((item) => item.getAttribute('value') === value);
        if (!part?.hasAttribute('disabled'))
            part?.querySelector('a[href]')?.click();
    };
    const changed = (event) => {
        // valuechange is cancelable and fires before the new value is committed.
        queueMicrotask(() => {
            sync();
            if (!event.defaultPrevented && event.detail.source === 'agent')
                navigate(event.detail.value);
        });
    };
    const choose = (event) => {
        const value = select.value;
        if (tabs.api.setValue(value, { reason: 'item-press', event }))
            navigate(value);
        sync();
    };
    tabs.addEventListener('valuechange', changed);
    select?.addEventListener('change', choose);
    // Attribute/property writes also update Flowbite's visual state.
    const observer = new MutationObserver(sync);
    parts.forEach((part) =>
        observer.observe(part.firstElementChild, {
            attributes: true,
            attributeFilter: ['aria-selected'],
        })
    );
    sync();
    return () => {
        connected = false;
        observer.disconnect();
        tabs.removeEventListener('valuechange', changed);
        select?.removeEventListener('change', choose);
    };
}
