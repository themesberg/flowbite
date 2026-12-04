import { reserveDropdownPreviewSpace } from './docs-dropdown-preview-layout';

export function reserveFormControlsSpace(document) {
    const dropdownHeight = reserveDropdownPreviewSpace(document);
    if (dropdownHeight) return dropdownHeight;
    const wrapper = document.getElementById('exampleWrapper');
    const triggers = [
        ...wrapper.querySelectorAll(
            '[data-collapse-toggle],[data-form-collapse-toggle]'
        ),
    ];
    const calendars = [...wrapper.querySelectorAll('input')]
        .filter((input) => input.datepicker?.picker)
        .map((input) => ({ input, panel: input.datepicker.picker.element }));
    if (!triggers.length && !calendars.length) return;
    const panels = triggers.map((trigger) =>
        document.getElementById(
            trigger.dataset.collapseToggle || trigger.dataset.formCollapseToggle
        )
    );
    const styles = [...panels, ...calendars.map(({ panel }) => panel)].map(
        (panel) => [panel, panel.getAttribute('style')]
    );
    try {
        document.body.style.paddingTop = '40px';
        document.body.style.paddingBottom = '40px';
        panels.forEach((panel) =>
            panel.style.setProperty(
                'display',
                panel.classList.contains('grid')
                    ? 'grid'
                    : panel.classList.contains('flex')
                    ? 'flex'
                    : 'block',
                'important'
            )
        );
        let bottom = wrapper.getBoundingClientRect().bottom;
        for (const { input, panel } of calendars) {
            panel.style.setProperty('display', 'block', 'important');
            bottom = Math.max(
                bottom,
                input.getBoundingClientRect().bottom +
                    panel.getBoundingClientRect().height +
                    8
            );
        }
        const height = Math.ceil(bottom + 40);
        document.body.style.height = `${height}px`;
        document.defaultView.frameElement.style.height = `${height}px`;
        return height;
    } finally {
        styles.forEach(([panel, style]) =>
            style === null
                ? panel.removeAttribute('style')
                : panel.setAttribute('style', style)
        );
    }
}
