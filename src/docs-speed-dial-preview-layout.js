const measured = new WeakMap();

export function reserveSpeedDialPreviewSpace(document) {
    const wrapper = document.getElementById('exampleWrapper');
    const view = document.defaultView;
    const dials = Object.values(
        view.FlowbiteInstances?.getInstances('Dial') || {}
    ).filter((dial) => wrapper.contains(dial._parentEl));
    if (!dials.length) return;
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
        let height = 0;
        let padding = 40;
        const anchors = new Map();
        for (const dial of dials) {
            const root = dial._parentEl;
            const panel = dial._targetEl;
            // Computed top resolves to pixels even for bottom-anchored dials.
            // Preserve the corner specified by the example's positioning class.
            const anchoredTop = root.classList.contains('top-6');
            anchors.set(root, anchoredTop);
            root.style.maxWidth = 'calc(100vw - 48px)';
            // Measure the full menu without opening it or emitting an action.
            const original = panel.getAttribute('style');
            panel.style.setProperty('display', 'flex', 'important');
            panel.style.setProperty('visibility', 'hidden', 'important');
            height = Math.max(height, root.getBoundingClientRect().height);
            for (const control of panel.querySelectorAll(
                '[data-tooltip-placement="top"], [data-tooltip-placement="bottom"]'
            )) {
                const id =
                    control.dataset.tooltipTarget ||
                    control.dataset.speedDialTooltip;
                const tooltip = [
                    ...root.querySelectorAll('[role="tooltip"]'),
                ].find((el) => el.id === id);
                if (tooltip)
                    padding = Math.max(
                        padding,
                        tooltip.getBoundingClientRect().height + 16
                    );
            }
            if (original === null) panel.removeAttribute('style');
            else panel.setAttribute('style', original);
        }
        for (const [root, anchoredTop] of anchors) {
            root.style.top = anchoredTop ? `${padding}px` : 'auto';
            root.style.bottom = anchoredTop ? 'auto' : `${padding}px`;
        }
        layout = { key, padding, height: Math.ceil(height + padding * 2) };
        measured.set(document, layout);
    }
    document.body.style.paddingTop = `${layout.padding}px`;
    document.body.style.paddingBottom = `${layout.padding}px`;
    wrapper.style.paddingTop = '0px';
    wrapper.style.height = `${layout.height - layout.padding * 2}px`;
    document.body.style.height = `${layout.height}px`;
    view.frameElement.style.height = `${layout.height}px`;
    return layout.height;
}
