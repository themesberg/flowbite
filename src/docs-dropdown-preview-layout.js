const measured = new WeakMap();
const padding = 40;

// Reserve the complete dropdown footprint, including menus that are currently
// closed. Measuring without opening them avoids actions, transitions, or a
// resize each time the agent chooses a different menu.
export function reserveDropdownPreviewSpace(document) {
    const wrapper = document.getElementById('exampleWrapper');
    const view = document.defaultView;
    const dropdowns = Object.values(
        view.FlowbiteInstances?.getInstances('Dropdown') || {}
    ).filter((dropdown) => wrapper.contains(dropdown._triggerEl));
    if (!dropdowns.length) return;
    // Navbar examples start at the top; standalone dropdowns stay padded.
    const topPadding = wrapper.querySelector('nav') ? 0 : padding;

    const html = document.documentElement;
    const key = [
        view.innerWidth,
        html.dataset.theme,
        html.className,
        html.getAttribute('dir'),
        document.fonts?.status,
        view.getComputedStyle(document.body).fontFamily,
    ].join(':');
    let layout = measured.get(document);
    if (layout?.key !== key) {
        const originals = new Map();
        const save = (node) => {
            if (!originals.has(node))
                originals.set(node, node.getAttribute('style'));
        };
        const reveal = (node) => {
            save(node);
            node.style.setProperty('display', 'block', 'important');
        };
        const position = (node, top) => {
            reveal(node);
            node.style.setProperty('position', 'fixed', 'important');
            node.style.setProperty('inset', 'auto', 'important');
            node.style.setProperty('top', `${top}px`, 'important');
            node.style.setProperty('transform', 'none', 'important');
        };

        document.body.style.setProperty(
            'padding-top',
            `${topPadding}px`,
            'important'
        );
        document.body.style.setProperty(
            'padding-bottom',
            `${padding}px`,
            'important'
        );
        wrapper.style.paddingTop = '0px';
        wrapper.style.paddingBottom = '0px';
        try {
            // The mobile navbar and nested menus must be measured in their
            // expanded layout too, even when the preview starts collapsed.
            wrapper
                .querySelectorAll(
                    '[data-collapse-toggle], [data-dropdown-navigation-toggle]'
                )
                .forEach((trigger) => {
                    const panel = document.getElementById(
                        trigger.dataset.collapseToggle ||
                            trigger.dataset.dropdownNavigationToggle
                    );
                    if (panel) reveal(panel);
                });
            dropdowns.forEach(({ _targetEl }) => position(_targetEl, 0));
            const bounds = wrapper.getBoundingClientRect();
            let top = bounds.top;
            let bottom = bounds.bottom;
            // Parents precede their nested menus, so submenu triggers are
            // measured at their parent's intended position.
            const ordered = [...dropdowns].sort((a, b) =>
                a._targetEl.contains(b._triggerEl)
                    ? -1
                    : b._targetEl.contains(a._triggerEl)
                    ? 1
                    : 0
            );
            for (const dropdown of ordered) {
                const trigger = dropdown._triggerEl.getBoundingClientRect();
                const panel = dropdown._targetEl;
                const height = panel.getBoundingClientRect().height;
                const [side, alignment] =
                    dropdown._options.placement.split('-');
                const distance = Number(dropdown._options.offsetDistance) || 0;
                const skidding = Number(dropdown._options.offsetSkidding) || 0;
                let y;
                if (side === 'top') y = trigger.top - distance - height;
                else if (side === 'bottom') y = trigger.bottom + distance;
                else {
                    y =
                        alignment === 'start'
                            ? trigger.top
                            : alignment === 'end'
                            ? trigger.bottom - height
                            : trigger.top + (trigger.height - height) / 2;
                    y += skidding;
                }
                position(panel, y);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y + height);
            }
            // The date-range example also opens calendars inside its menu.
            wrapper.querySelectorAll('input').forEach((input) => {
                const picker = input.datepicker?.picker;
                if (!picker) return;
                reveal(picker.element);
                bottom = Math.max(
                    bottom,
                    input.getBoundingClientRect().bottom +
                        picker.element.getBoundingClientRect().height
                );
            });
            wrapper.style.paddingTop = `${bounds.top - top}px`;
            wrapper.style.paddingBottom = `${bottom - bounds.bottom}px`;
            layout = {
                key,
                height: Math.ceil(bottom - top + topPadding + padding),
            };
            measured.set(document, layout);
        } finally {
            for (const [node, style] of originals) {
                if (style === null) node.removeAttribute('style');
                else node.setAttribute('style', style);
            }
        }
    }

    document.body.style.height = `${layout.height}px`;
    view.frameElement.style.height = `${layout.height}px`;
    // Reposition synchronously after changing the viewport. Popper otherwise
    // waits for a resize event and briefly uses the old, cramped placement.
    dropdowns.forEach((dropdown) => {
        if (dropdown.isVisible()) dropdown._popperInstance.forceUpdate();
    });
    return layout.height;
}
