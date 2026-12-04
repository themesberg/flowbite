import '@ui-sdk/web/pagination';
import { observe, elementOf } from '@ui-sdk/web/observe';
import { Tooltip } from 'flowbite';

const paginationBindings = new WeakMap();
// Also follow silent property writes from a router or application state.
observe((change) => {
    if (change.component !== 'pagination' || change.key !== 'page') return;
    const binding = paginationBindings.get(elementOf(change.ref));
    if (binding) queueMicrotask(binding.render);
});

export function initPagination(root) {
    if (paginationBindings.has(root)) return paginationBindings.get(root);
    const form = root.querySelector('flowbite-form');
    const size = root.querySelector('[data-page-size]');
    const select = root.querySelector('[data-page-select]');
    const input = root.querySelector('[data-page-input]');
    const links = [
        ...root.querySelectorAll('[data-page-window] ui-pagination-link'),
    ];

    const render = () => {
        const page = root.api.getPage();
        const count = root.api.getPageCount();
        // Keep five page slots, moving the window when a distant page is chosen.
        const start = Math.max(1, Math.min(page - 2, count - links.length + 1));
        links.forEach((link, index) => {
            const number = start + index;
            const button = link.querySelector('button');
            link.setAttribute('page', String(number));
            button.textContent = String(number);
            button.setAttribute('aria-label', `Page ${number}`);
            link.closest('ui-pagination-item').classList.toggle(
                'hidden',
                number > count
            );
        });
        const perPage = Number(root.getAttribute('page-size')) || 10;
        const total = Number(root.getAttribute('total')) || 0;
        const values = {
            start: total ? (page - 1) * perPage + 1 : 0,
            end: Math.min(page * perPage, total),
            total,
        };
        for (const [key, value] of Object.entries(values)) {
            const label = root.querySelector(`[data-range-${key}]`);
            if (label) label.textContent = String(value);
        }
        const label = root.querySelector('[data-page-label]');
        if (label) label.textContent = `${page} of ${count}`;
        if (select) {
            if (select.options.length !== count) {
                select.replaceChildren(
                    ...Array.from({ length: count }, (_, index) => {
                        const option =
                            root.ownerDocument.createElement('option');
                        option.value = String(index + 1);
                        option.textContent = String(index + 1).padStart(2, '0');
                        return option;
                    })
                );
            }
            select.value = String(page);
        }
        if (size) size.value = String(perPage);
        const totalField = root.querySelector('input:disabled');
        if (totalField) totalField.placeholder = `of ${count} pages`;
        form?.api.sync();
    };

    const goToInput = () => {
        const page = Number(input.value);
        const valid =
            /^\d+$/.test(input.value) &&
            Number.isSafeInteger(page) &&
            page >= 1 &&
            page <= root.api.getPageCount();
        input.setCustomValidity(
            valid ? '' : `Enter a page from 1 to ${root.api.getPageCount()}.`
        );
        if (valid) root.api.setPage(page);
        form?.api.sync();
        return valid;
    };
    // Read after the form adapter has processed cancelable valuechange events.
    form?.addEventListener('change', () =>
        queueMicrotask(() => {
            if (
                size &&
                Number(size.value) !== Number(root.getAttribute('page-size'))
            ) {
                root.setAttribute('page-size', size.value);
                root.api.first();
            }
            if (select) root.api.setPage(Number(select.value));
            if (input?.hasAttribute('data-page-on-change')) goToInput();
            render();
        })
    );
    input?.addEventListener('input', () => input.setCustomValidity(''));
    root.querySelector('[data-page-form]')?.addEventListener(
        'submit',
        (event) => {
            if (event.defaultPrevented) return;
            event.preventDefault();
            if (!goToInput()) input.reportValidity();
        }
    );
    const observer = new MutationObserver(render);
    observer.observe(root, {
        attributes: true,
        attributeFilter: ['total', 'page-size', 'page-count'],
    });

    const tooltips = [
        ...root.querySelectorAll('[data-pagination-tooltip]'),
    ].map(
        (trigger) =>
            new Tooltip(
                root.ownerDocument.getElementById(
                    trigger.dataset.paginationTooltip
                ),
                trigger,
                { placement: 'top', triggerType: 'hover' },
                { id: trigger.dataset.paginationTooltip, override: true }
            )
    );
    const binding = { render, tooltips };
    paginationBindings.set(root, binding);
    // Custom-element parts bind together in a microtask after registration.
    queueMicrotask(render);
    return binding;
}
