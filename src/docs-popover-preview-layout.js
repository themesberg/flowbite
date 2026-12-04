const measured = new WeakMap();
const padding = 40;

// Measure closed panels without opening them or emitting actions. Both runtimes
// reserve the same complete footprint, including the company profile's menu.
export function reservePopoverPreviewSpace(document) {
    return reserveFloatingPreviewSpace(document, 'Popover');
}

export function reserveTooltipPreviewSpace(document) {
    return reserveFloatingPreviewSpace(document, 'Tooltip');
}

function reserveFloatingPreviewSpace(document, type) {
    const wrapper = document.getElementById('exampleWrapper');
    const view = document.defaultView;
    const instances = view.FlowbiteInstances;
    const popovers = Object.values(instances?.getInstances(type) || {});
    const dropdowns =
        type === 'Popover'
            ? Object.values(instances?.getInstances('Dropdown') || {})
            : [];
    const floating = [...popovers, ...dropdowns].filter((instance) =>
        wrapper.contains(instance._triggerEl)
    );
    if (!popovers.length) return;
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
        document.body.style.paddingTop = `${padding}px`;
        document.body.style.paddingBottom = `${padding}px`;
        wrapper.style.paddingTop = '0px';
        wrapper.style.paddingBottom = '0px';
        const originals = new Map();
        const position = (panel, top, left = padding) => {
            if (!originals.has(panel))
                originals.set(panel, panel.getAttribute('style'));
            panel.style.setProperty('display', 'block', 'important');
            panel.style.setProperty('visibility', 'hidden', 'important');
            panel.style.setProperty('position', 'fixed', 'important');
            panel.style.setProperty('inset', 'auto', 'important');
            panel.style.setProperty('top', `${top}px`, 'important');
            panel.style.setProperty('left', `${left}px`, 'important');
            panel.style.setProperty('transform', 'none', 'important');
        };
        const placements = new Map();
        try {
            floating.forEach(({ _targetEl: panel }) => {
                // Fit wide informational cards inside phone previews too.
                panel.style.maxWidth = `calc(100vw - ${padding * 2}px)`;
                position(panel, 0);
            });
            const bounds = wrapper.getBoundingClientRect();
            let top = bounds.top;
            let bottom = bounds.bottom;
            const ordered = [...floating].sort((a, b) =>
                a._targetEl.contains(b._triggerEl)
                    ? -1
                    : b._targetEl.contains(a._triggerEl)
                    ? 1
                    : 0
            );
            for (const instance of ordered) {
                const trigger = instance._triggerEl.getBoundingClientRect();
                const panel = instance._targetEl;
                const { width, height } = panel.getBoundingClientRect();
                const distance =
                    Number(
                        instance._options.offset ??
                            instance._options.offsetDistance ??
                            (type === 'Tooltip' ? 8 : 0)
                    ) || 0;
                let placement = instance._options.placement;
                let [side, alignment] = placement.split('-');
                if (
                    (side === 'left' &&
                        trigger.left - distance - width < padding) ||
                    (side === 'right' &&
                        trigger.right + distance + width >
                            view.innerWidth - padding)
                ) {
                    // A side panel cannot fit alongside its trigger on phones.
                    placement = side = 'bottom';
                    alignment = undefined;
                }
                const y =
                    side === 'top'
                        ? trigger.top - distance - height
                        : side === 'bottom'
                        ? trigger.bottom + distance
                        : alignment === 'start'
                        ? trigger.top
                        : alignment === 'end'
                        ? trigger.bottom - height
                        : trigger.top + (trigger.height - height) / 2;
                const x =
                    side === 'left'
                        ? trigger.left - distance - width
                        : side === 'right'
                        ? trigger.right + distance
                        : alignment === 'start'
                        ? trigger.left
                        : alignment === 'end'
                        ? trigger.right - width
                        : trigger.left + (trigger.width - width) / 2;
                position(
                    panel,
                    y,
                    Math.max(
                        padding,
                        Math.min(x, view.innerWidth - padding - width)
                    )
                );
                placements.set(instance, placement);
                top = Math.min(top, y);
                bottom = Math.max(bottom, y + height);
            }
            wrapper.style.paddingTop = `${bounds.top - top}px`;
            wrapper.style.paddingBottom = `${bottom - bounds.bottom}px`;
            layout = { key, height: Math.ceil(bottom - top + padding * 2) };
            measured.set(document, layout);
        } finally {
            for (const [panel, style] of originals) {
                if (style === null) panel.removeAttribute('style');
                else panel.setAttribute('style', style);
            }
        }
        for (const [instance, placement] of placements) {
            instance._popperInstance.setOptions((options) => ({
                ...options,
                placement,
                modifiers: [
                    ...options.modifiers,
                    { name: 'flip', options: { padding } },
                    {
                        name: 'preventOverflow',
                        options: { padding, altAxis: true },
                    },
                ],
            }));
        }
    }
    document.body.style.height = `${layout.height}px`;
    view.frameElement.style.height = `${layout.height}px`;
    floating.forEach((instance) => {
        if (instance.isVisible()) instance._popperInstance.forceUpdate();
    });
    return layout.height;
}
