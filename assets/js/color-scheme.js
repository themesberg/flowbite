function initializeColorScheme(win) {
    if (win.FlowbiteColorScheme) return win.FlowbiteColorScheme;

    const key = 'color-theme';
    const root = win.document.documentElement;
    const media = win.matchMedia('(prefers-color-scheme: dark)');
    const listeners = new Set();
    const normalize = (value) =>
        value === 'light' || value === 'dark' ? value : 'system';
    const readPreference = (fallback = 'system') => {
        try {
            return normalize(win.localStorage.getItem(key));
        } catch {
            return fallback;
        }
    };
    let preference = readPreference();
    let state;

    const apply = () => {
        const resolvedTheme =
            preference === 'system'
                ? media.matches
                    ? 'dark'
                    : 'light'
                : preference;
        root.classList.toggle('dark', resolvedTheme === 'dark');
        root.classList.toggle('light', resolvedTheme === 'light');
        root.style.colorScheme = resolvedTheme;
        root.setAttribute('data-color-scheme', preference);
        if (
            state?.preference === preference &&
            state?.resolvedTheme === resolvedTheme
        )
            return;
        state = { preference, resolvedTheme };
        listeners.forEach((listener) => listener());
    };

    const onSystemChange = () => {
        if (preference === 'system') apply();
    };
    const refresh = () => {
        preference = readPreference(preference);
        apply();
    };
    const onStorage = (event) => {
        if (event.key === key || event.key === null) refresh();
    };
    media.addEventListener('change', onSystemChange);
    win.addEventListener('storage', onStorage);
    win.addEventListener('pageshow', refresh);
    apply();

    win.FlowbiteColorScheme = {
        getState: () => state,
        setPreference(value) {
            preference = normalize(value);
            try {
                win.localStorage.setItem(key, preference);
            } catch {
                // Keep the choice for this visit when storage is unavailable.
            }
            apply();
        },
        subscribe(listener) {
            listeners.add(listener);
            return () => listeners.delete(listener);
        },
    };
    return win.FlowbiteColorScheme;
}

initializeColorScheme(window);
