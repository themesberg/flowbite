const measured = new WeakMap();

// Measure all card panels before painting, without changing either runtime's
// state. Reserve the largest panel in both vanilla and UI SDK previews.
export function reserveCardPanelHeight(document) {
    const panels = Array.from(
        document.querySelectorAll(
            '#exampleWrapper [role="tabpanel"], #exampleWrapper ui-tabs-panel'
        )
    );
    const containers = new Set(panels.map((panel) => panel.parentElement));
    for (const container of containers) {
        const html = document.documentElement;
        const key = [
            container.getBoundingClientRect().width,
            html.dataset.theme,
            html.className,
            html.getAttribute('dir'),
            document.fonts?.status,
        ].join(':');
        if (measured.get(container) === key) continue;
        const children = panels.filter(
            (panel) => panel.parentElement === container
        );
        const answers = Array.from(
            container.querySelectorAll('ui-accordion-panel')
        );
        container
            .querySelectorAll('[data-accordion-target]')
            .forEach((trigger) => {
                const answer = document.getElementById(
                    trigger.getAttribute('aria-controls')
                );
                if (answer) answers.push(answer);
            });
        const originals = [...children, ...answers].map((node) => ({
            node,
            hidden: node.getAttribute('hidden'),
            style: node.getAttribute('style'),
        }));
        try {
            for (const { node } of originals) {
                node.removeAttribute('hidden');
                node.style.setProperty(
                    'display',
                    answers.includes(node) ? 'none' : 'block',
                    'important'
                );
                node.style.setProperty(
                    'content-visibility',
                    'visible',
                    'important'
                );
            }
            // The FAQ opens one answer at a time. Reserve its longest answer,
            // rather than adding the height of every answer together.
            const heights = children.map((panel) => {
                let height = panel.getBoundingClientRect().height;
                for (const answer of answers.filter((answer) =>
                    panel.contains(answer)
                )) {
                    answer.style.setProperty('display', 'block', 'important');
                    height = Math.max(
                        height,
                        panel.getBoundingClientRect().height
                    );
                    answer.style.setProperty('display', 'none', 'important');
                }
                return height;
            });
            container.style.minHeight = `${Math.ceil(Math.max(...heights))}px`;
            measured.set(container, key);
        } finally {
            for (const { node, hidden, style } of originals) {
                if (hidden === null) node.removeAttribute('hidden');
                else node.setAttribute('hidden', hidden);
                if (style === null) node.removeAttribute('style');
                else node.setAttribute('style', style);
            }
        }
    }
}
