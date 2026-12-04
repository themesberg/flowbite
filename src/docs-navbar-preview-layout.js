const measured = new WeakMap();

export function reserveNavbarPreviewSpace(document) {
    const wrapper = document.getElementById('exampleWrapper');
    const nav = wrapper.querySelector('header, nav');
    if (!nav) return;
    const view = document.defaultView;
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
    const minimum =
        layout?.minimum ?? (parseFloat(document.body.style.height) || 0);
    const dropdowns = Object.values(
        view.FlowbiteInstances?.getInstances('Dropdown') || {}
    ).filter((item) => nav.contains(item._triggerEl));
    if (layout?.key !== key) {
        document.body.style.setProperty('padding-top', '0px', 'important');
        document.body.style.setProperty('padding-bottom', '40px', 'important');
        const originals = new Map();
        const style = (el, property, value) => {
            if (!originals.has(el)) originals.set(el, el.getAttribute('style'));
            el.style.setProperty(property, value, 'important');
        };
        try {
            nav.querySelectorAll(
                '[data-collapse-toggle], [data-navbar-toggle]:not([data-navbar-floating])'
            ).forEach((trigger) => {
                if (!trigger.getClientRects().length) return;
                const panel = document.getElementById(
                    trigger.dataset.collapseToggle ||
                        trigger.dataset.navbarToggle
                );
                style(panel, 'display', 'block');
            });
            const ordered = [...dropdowns].sort((a, b) =>
                a._targetEl.contains(b._triggerEl)
                    ? -1
                    : b._targetEl.contains(a._triggerEl)
                    ? 1
                    : 0
            );
            // The skeleton is intentionally scrollable page content. Reserve
            // room for the navigation and menus, not its full document height.
            let bottom = nav.getBoundingClientRect().bottom;
            for (const dropdown of ordered) {
                if (!dropdown._triggerEl.getClientRects().length) continue;
                const panel = dropdown._targetEl;
                style(panel, 'display', 'block');
                style(panel, 'position', 'fixed');
                style(panel, 'inset', 'auto');
                style(panel, 'transform', 'none');
                const trigger = dropdown._triggerEl.getBoundingClientRect();
                const height = panel.getBoundingClientRect().height;
                const [side, alignment] =
                    dropdown._options.placement.split('-');
                const distance = Number(dropdown._options.offsetDistance) || 0;
                const y =
                    side === 'bottom'
                        ? trigger.bottom + distance
                        : side === 'top'
                        ? trigger.top - distance - height
                        : alignment === 'start'
                        ? trigger.top
                        : alignment === 'end'
                        ? trigger.bottom - height
                        : trigger.top + (trigger.height - height) / 2;
                style(panel, 'top', `${y}px`);
                bottom = Math.max(bottom, y + height);
            }
            layout = {
                key,
                minimum,
                height: Math.max(minimum, Math.ceil(bottom + 40)),
            };
            measured.set(document, layout);
        } finally {
            for (const [el, original] of originals) {
                if (original === null) el.removeAttribute('style');
                else el.setAttribute('style', original);
            }
        }
    }
    document.body.style.height = `${layout.height}px`;
    view.frameElement.style.maxHeight = 'none';
    view.frameElement.style.height = `${layout.height}px`;
    dropdowns
        .filter((dropdown) => dropdown.isVisible())
        .forEach((dropdown) => dropdown._popperInstance.forceUpdate());
    return layout.height;
}
