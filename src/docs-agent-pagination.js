import { createAgent } from '@ui-sdk/web/agent';
import '../assets/agentic/forms/adapter';
import { initPagination } from '../assets/agentic/pagination/pagination';
import { createHighlighter } from './docs-agent-highlight';

function pause(milliseconds, signal) {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        const timer = setTimeout(finish, milliseconds);
        signal.addEventListener('abort', finish, { once: true });
    });
}

export function createPaginationSimulation(wrapper) {
    const agent = createAgent();
    const roots = [...wrapper.querySelectorAll('ui-pagination')];
    const bindings = roots.map(initPagination);
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const document = wrapper.ownerDocument;
        const focus = document.activeElement;
        const initial = roots.map((root) => ({
            root,
            page: root.page,
            size: root.getAttribute('page-size'),
            fields: [...root.querySelectorAll('input,select')].map((field) => ({
                field,
                value: field.value,
                error: field.validity.customError
                    ? field.validationMessage
                    : '',
            })),
        }));
        const restoreFields = () =>
            initial.forEach(({ root, fields }) => {
                fields.forEach(({ field, value, error }) => {
                    field.value = value;
                    field.setCustomValidity(error);
                });
                root.querySelector('flowbite-form')?.api.sync();
            });
        const restore = () => {
            selection.clear();
            initial.forEach(({ root, page, size }, index) => {
                if (size === null) root.removeAttribute('page-size');
                else root.setAttribute('page-size', size);
                root.page = page;
                bindings[index].render();
                bindings[index].tooltips.forEach((tooltip) => tooltip.hide());
            });
            restoreFields();
            // Page changes update labels after the SDK commits its state.
            queueMicrotask(restoreFields);
            if (focus?.isConnected && focus !== document.body)
                focus.focus({ preventScroll: true });
        };
        signal.addEventListener('abort', restore, { once: true });
        const act = async (root, action, args, target, kind = 'pagination') => {
            if (signal.aborted || !target) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(450, signal);
            if (signal.aborted) return;
            const label = (
                kind === 'pagination'
                    ? root
                    : root.querySelector('flowbite-form')
            ).getAttribute('aria-label');
            const entry = (await agent.query({ kind })).find(
                (item) => item.label === label
            );
            if (signal.aborted) return;
            if (!entry)
                throw new Error(
                    `Pagination control "${label}" is unavailable.`
                );
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Unable to change page.'
                );
            await pause(650, signal);
        };
        try {
            for (const root of roots) {
                if (signal.aborted) break;
                selection.select(root, { cursorPlacement: 'top-left' });
                await pause(450, signal);
                const next = root.querySelector('ui-pagination-next button');
                const previous = root.querySelector(
                    'ui-pagination-previous button'
                );
                const pages = root.querySelectorAll('ui-pagination-link');
                if (pages.length) {
                    for (const page of [2, 4, 5]) {
                        if (signal.aborted) break;
                        const link = root.querySelector(
                            `ui-pagination-link[page="${page}"] button`
                        );
                        await act(root, 'setPage', [page], link);
                    }
                } else if (next) {
                    await act(root, 'next', [], next);
                    await act(root, 'next', [], next);
                    await act(root, 'next', [], next);
                }
                if (previous) await act(root, 'previous', [], previous);
                if (next) await act(root, 'next', [], next);
                const size = root.querySelector('[data-page-size]');
                const select = root.querySelector('[data-page-select]');
                const input = root.querySelector('[data-page-input]');
                if (size) {
                    await act(
                        root,
                        'setValue',
                        [size.id, '25'],
                        size,
                        'flowbite-form'
                    );
                    await act(root, 'next', [], next);
                }
                if (select) {
                    await act(
                        root,
                        'setValue',
                        [select.id, '7'],
                        select,
                        'flowbite-form'
                    );
                    await act(root, 'next', [], next);
                }
                if (input) {
                    for (const page of ['12', '24', '7']) {
                        await act(
                            root,
                            'setValue',
                            [input.id, page],
                            input,
                            'flowbite-form'
                        );
                        const go = root.querySelector('button[type="submit"]');
                        if (go)
                            await act(
                                root,
                                'press',
                                ['Go'],
                                go,
                                'flowbite-form'
                            );
                    }
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
