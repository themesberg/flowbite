const codeTypes = ['html', 'javascript', 'agentic'];

function updateExpandCode(element) {
    const wrapper = element.querySelector('[data-code-wrapper]');
    const button = element.querySelector('[data-expand-code]');
    if (!wrapper || !button) return;
    const collapsed = wrapper.classList.contains('max-h-72');
    const overflowing = wrapper.scrollHeight > wrapper.clientHeight + 1;
    button.classList.toggle('hidden', !collapsed || !overflowing);
    button.setAttribute('aria-expanded', String(!collapsed));
}

export function initiateExpandCode(element) {
    const wrapper = element.querySelector('[data-code-wrapper]');
    const button = element.querySelector('[data-expand-code]');
    if (!wrapper || !button) return;

    button.addEventListener('click', () => {
        wrapper.classList.remove('max-h-72');
        updateExpandCode(element);
    });

    // Highlighting is asynchronous. Watch the panels' natural heights too:
    // the outer wrapper stops resizing once it reaches its collapsed limit.
    const resize = new ResizeObserver(() => updateExpandCode(element));
    resize.observe(wrapper);
    wrapper.querySelectorAll('[role="tabpanel"]').forEach((panel) => {
        resize.observe(panel);
    });
    updateExpandCode(element);
}

export function selectCodeTab(element, type, expand = false) {
    if (!codeTypes.includes(type)) return;
    const selected = element.querySelector(`[data-toggle-${type}-code]`);
    if (!selected) return;

    codeTypes.forEach((name) => {
        const button = element.querySelector(`[data-toggle-${name}-code]`);
        const panel = element.querySelector(`[data-code-wrapper-${name}]`);
        const active = name === type;
        button?.classList.toggle('!bg-neutral-tertiary', active);
        button?.setAttribute('aria-selected', String(active));
        button?.setAttribute('tabindex', active ? '0' : '-1');
        panel?.classList.toggle('hidden', !active);
    });
    element
        .querySelector('.copy-to-clipboard-button')
        ?.setAttribute('data-clipboard-content-type', type);
    if (expand) {
        element
            .querySelector('[data-code-wrapper]')
            ?.classList.remove('max-h-72');
    }
    updateExpandCode(element);
    element.dispatchEvent(
        new CustomEvent('docs:code-tab', { detail: { type } })
    );
}

export function initiateCodeTabs(element) {
    const buttons = codeTypes
        .map((type) => element.querySelector(`[data-toggle-${type}-code]`))
        .filter(Boolean);

    buttons.forEach((button) => {
        const type = codeTypes.find((name) =>
            button.hasAttribute(`data-toggle-${name}-code`)
        );
        button.addEventListener('click', () =>
            selectCodeTab(element, type, type !== 'agentic')
        );
        button.addEventListener('keydown', (event) => {
            let next = buttons.indexOf(button);
            const direction =
                getComputedStyle(button).direction === 'rtl' ? -1 : 1;
            if (event.key === 'ArrowRight') next += direction;
            else if (event.key === 'ArrowLeft') next -= direction;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = buttons.length - 1;
            else return;

            event.preventDefault();
            const target = buttons[(next + buttons.length) % buttons.length];
            target.focus();
            target.click();
        });
    });
    selectCodeTab(element, 'html');
}

export function getSelectedCode(element) {
    const type =
        element
            .querySelector('.copy-to-clipboard-button')
            ?.getAttribute('data-clipboard-content-type') || 'html';
    if (!codeTypes.includes(type)) return '';
    const attribute = `data-clipboard-content-${type}`;
    return (
        element.querySelector(`[${attribute}]`)?.getAttribute(attribute) || ''
    );
}
