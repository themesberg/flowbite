// Keep the mobile select and the desktop tabs on the same UI SDK state.
export function connectCardTabs(tabs) {
    const select = tabs.querySelector('[data-card-tab-select]');
    if (!select) return () => undefined;
    let connected = true;
    const sync = () => {
        if (connected) select.value = tabs.api.getValue();
    };
    const change = () => {
        tabs.api.setValue(select.value);
        sync();
    };
    // valuechange is cancelable and fires before the SDK commits its state.
    const changed = () => queueMicrotask(sync);
    select.addEventListener('change', change);
    tabs.addEventListener('valuechange', changed);
    sync();
    return () => {
        connected = false;
        select.removeEventListener('change', change);
        tabs.removeEventListener('valuechange', changed);
    };
}
