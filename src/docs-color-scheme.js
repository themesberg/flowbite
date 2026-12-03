export function initiateColorSchemeMenu() {
    const trigger = document.getElementById('color-scheme-toggle');
    const menu = document.getElementById('color-scheme-menu');
    const scheme = window.FlowbiteColorScheme;
    if (!trigger || !menu || !scheme) return;

    const options = Array.from(
        menu.querySelectorAll('[data-color-scheme-option]')
    );
    const labels = { light: 'Light', dark: 'Dark', system: 'System' };
    const sync = () => {
        const { preference } = scheme.getState();
        trigger.setAttribute('aria-label', `Color mode: ${labels[preference]}`);
        options.forEach((option) => {
            const selected = option.dataset.colorSchemeOption === preference;
            option.setAttribute('aria-checked', String(selected));
            option
                .querySelector('[data-color-scheme-check]')
                .classList.toggle('invisible', !selected);
        });
    };
    const isOpen = () => trigger.getAttribute('aria-expanded') === 'true';
    const close = (restoreFocus = false) => {
        menu.classList.add('hidden');
        trigger.setAttribute('aria-expanded', 'false');
        if (restoreFocus) trigger.focus();
    };
    const open = (
        index = options.findIndex(
            (option) => option.getAttribute('aria-checked') === 'true'
        )
    ) => {
        menu.classList.remove('hidden');
        trigger.setAttribute('aria-expanded', 'true');
        options[Math.max(0, index)].focus();
    };
    trigger.addEventListener('click', () => (isOpen() ? close() : open()));
    trigger.addEventListener('keydown', (event) => {
        if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
        event.preventDefault();
        open(event.key === 'ArrowDown' ? 0 : options.length - 1);
    });
    menu.addEventListener('keydown', (event) => {
        const index = options.indexOf(document.activeElement);
        const targets = {
            ArrowDown: (index + 1) % options.length,
            ArrowUp: (index + options.length - 1) % options.length,
            Home: 0,
            End: options.length - 1,
        };
        if (event.key in targets) {
            event.preventDefault();
            options[targets[event.key]].focus();
        }
    });
    options.forEach((option) => {
        option.addEventListener('click', () => {
            scheme.setPreference(option.dataset.colorSchemeOption);
            close(true);
        });
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && isOpen()) {
            event.preventDefault();
            close(true);
        }
    });
    const dismissOutside = (event) => {
        if (!menu.contains(event.target) && !trigger.contains(event.target))
            close();
    };
    document.addEventListener('pointerdown', dismissOutside);
    document.addEventListener('focusin', dismissOutside);
    scheme.subscribe(sync);
    sync();
}
