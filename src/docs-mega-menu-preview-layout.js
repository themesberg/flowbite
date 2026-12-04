const measured = new WeakMap();

// Measure the fully expanded layout synchronously, without clicking controls
// or changing the adapter state. Both runtimes reserve the same footprint.
export function reserveMegaMenuPreviewSpace(document) {
    const wrapper = document.getElementById('exampleWrapper');
    const nav = wrapper.querySelector('nav');
    if (!nav) return;
    const view = document.defaultView;
    const toggle = nav.querySelector(
        '[data-mega-menu-navigation-toggle], [data-collapse-toggle]'
    );
    const navigation = document.getElementById(
        toggle.dataset.megaMenuNavigationToggle || toggle.dataset.collapseToggle
    );
    const trigger = navigation.querySelector(
        '[data-mega-menu-toggle], [data-dropdown-toggle], [data-collapse-toggle]'
    );
    const panel = document.getElementById(
        trigger.dataset.megaMenuToggle ||
            trigger.dataset.dropdownToggle ||
            trigger.dataset.collapseToggle
    );
    const dropdown = Object.values(
        view.FlowbiteInstances?.getInstances('Dropdown') || {}
    ).find((instance) => instance._targetEl === panel);
    const html = document.documentElement;
    const key = [
        view.innerWidth,
        html.dataset.theme,
        html.className,
        html.dir,
        document.fonts?.status,
        view.getComputedStyle(document.body).fontFamily,
    ].join(':');
    let layout = measured.get(document);
    if (layout?.key !== key) {
        // Navigation sits against the top of the preview, like a page header.
        document.body.style.setProperty('padding-top', '0px', 'important');
        document.body.style.setProperty('padding-bottom', '40px', 'important');
        wrapper.style.minHeight = '';
        const originalNavigation = navigation.getAttribute('style');
        const originalPanel = panel.getAttribute('style');
        try {
            if (toggle.getClientRects().length)
                navigation.style.setProperty('display', 'block', 'important');
            panel.style.setProperty(
                'display',
                dropdown ? 'grid' : 'block',
                'important'
            );
            if (dropdown) {
                panel.style.setProperty('position', 'absolute', 'important');
                panel.style.setProperty('inset', 'auto', 'important');
                panel.style.setProperty('transform', 'none', 'important');
                panel.style.setProperty(
                    'top',
                    `${
                        trigger.getBoundingClientRect().bottom +
                        dropdown._options.offsetDistance
                    }px`,
                    'important'
                );
            }
            const bounds = wrapper.getBoundingClientRect();
            const bottom = Math.max(
                bounds.bottom,
                panel.getBoundingClientRect().bottom
            );
            layout = { key, height: Math.ceil(bottom - bounds.top) };
            measured.set(document, layout);
        } finally {
            for (const [element, style] of [
                [navigation, originalNavigation],
                [panel, originalPanel],
            ]) {
                if (style === null) element.removeAttribute('style');
                else element.setAttribute('style', style);
            }
        }
    }
    wrapper.style.minHeight = `${layout.height}px`;
    const height = layout.height + 40;
    document.body.style.height = `${height}px`;
    view.frameElement.style.height = `${height}px`;
    if (dropdown?.isVisible()) dropdown._popperInstance.forceUpdate();
    return height;
}
