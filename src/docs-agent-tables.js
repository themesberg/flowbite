import '../assets/agentic/tables/table';
import '../assets/agentic/dropdowns/adapter';
import '../assets/agentic/forms/adapter';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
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

export function createTableSimulation(wrapper) {
    const agent = createAgent(),
        document = wrapper.ownerDocument;
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const host = wrapper.querySelector('flowbite-table'),
            root = host.firstElementChild;
        const active = document.activeElement,
            minHeight = wrapper.style.minHeight;
        const fields = [
            ...wrapper.querySelectorAll('input,textarea,select'),
        ].map((el) => ({
            el,
            value: el.value,
            checked: el.checked,
            indeterminate: el.indeterminate,
        }));
        const attributes = [...wrapper.querySelectorAll('tr,th')].map((el) => ({
            el,
            hidden: el.hidden,
            sort: el.getAttribute('aria-sort'),
        }));
        const bodies = [...root.querySelector('table').tBodies].map((el) => [
            el,
            [...el.children],
        ]);
        const scrolling = [
            document.documentElement,
            document.body,
            ...wrapper.querySelectorAll('*'),
        ].map((el) => [el, el.scrollTop, el.scrollLeft]);
        const dropdowns = [
            ...wrapper.querySelectorAll('flowbite-dropdown'),
        ].map((el) => ({
            el,
            open: el.api.isOpen(),
            value: el.api.getValue(),
        }));
        const initial = (await agent.query({ kind: 'flowbite-table' })).find(
            (entry) => elementOf(entry.ref) === root
        );
        if (signal.aborted) {
            selection.destroy();
            return;
        }
        wrapper.style.minHeight = `${wrapper.getBoundingClientRect().height}px`;
        const restore = () => {
            selection.clear();
            fields.forEach(({ el, value, checked, indeterminate }) => {
                el.value = value;
                if ('checked' in el) el.checked = checked;
                if ('indeterminate' in el) el.indeterminate = indeterminate;
            });
            bodies.forEach(([body, rows]) =>
                rows.forEach((row) => body.append(row))
            );
            attributes.forEach(({ el, hidden, sort }) => {
                el.hidden = hidden;
                if (sort === null) el.removeAttribute('aria-sort');
                else el.setAttribute('aria-sort', sort);
            });
            dropdowns.forEach(({ el, open, value }) => {
                el.api.restoreValue(value);
                if (el.api.isOpen() !== open) el.api.setOpen(open);
            });
            if (initial.value.editor)
                host.api.restoreEditor(
                    initial.value.editor.open,
                    initial.value.editor.row
                );
            wrapper
                .querySelectorAll('flowbite-form')
                .forEach((el) => el.api.sync());
            host.api.sync();
            scrolling.forEach(([el, top, left]) => {
                el.scrollTop = top;
                el.scrollLeft = left;
            });
            wrapper.style.minHeight = minHeight;
            if (active?.isConnected && active !== document.body)
                active.focus({ preventScroll: true });
            else document.activeElement?.blur();
        };
        const act = async (component, element, action, args) => {
            if (signal.aborted) return;
            const entries = await agent.query({ kind: component });
            if (signal.aborted) return;
            const entry = entries.find(
                (item) => elementOf(item.ref) === element
            );
            if (!entry) throw new Error(`The ${component} is unavailable.`);
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Table action failed.'
                );
        };
        const perform = (action, args) =>
            act('flowbite-table', root, action, args);
        const highlight = async (el) => {
            if (signal.aborted || !el) return;
            // Scroll only the preview's own containers, including wide tables.
            for (
                let parent = el.parentElement;
                parent && parent !== wrapper;
                parent = parent.parentElement
            ) {
                const style = document.defaultView.getComputedStyle(parent);
                const bounds = parent.getBoundingClientRect(),
                    rect = el.getBoundingClientRect();
                if (['auto', 'scroll'].includes(style.overflowX)) {
                    if (rect.right > bounds.right - 8)
                        parent.scrollLeft += rect.right - bounds.right + 8;
                    else if (rect.left < bounds.left + 8)
                        parent.scrollLeft -= bounds.left + 8 - rect.left;
                }
                if (['auto', 'scroll'].includes(style.overflowY)) {
                    if (rect.bottom > bounds.bottom - 12)
                        parent.scrollTop += rect.bottom - bounds.bottom + 12;
                    else if (rect.top < bounds.top + 12)
                        parent.scrollTop -= bounds.top + 12 - rect.top;
                }
            }
            selection.select(el, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            const rows = [...root.querySelector('table').tBodies[0].rows];
            for (const row of [rows[0], rows[1], rows.at(-1)].filter(
                (row, i, all) => all.indexOf(row) === i
            )) {
                if (signal.aborted) break;
                await agent.query({ kind: 'flowbite-table' });
                await highlight(
                    row.querySelector('[data-table-label]') || row.cells[0]
                );
            }
            if (host.hasAttribute('searchable')) {
                await highlight(root.querySelector('[data-table-search]'));
                await perform('setQuery', [initial.value.rows[1].label]);
                await pause(650, signal);
                await perform('setQuery', ['']);
            }
            if (host.hasAttribute('sortable')) {
                await highlight(
                    root.querySelector('[data-table-sort="price"]')
                );
                await perform('sort', ['price', 'ascending']);
                await pause(650, signal);
                await perform('sort', ['price', 'descending']);
            }
            if (host.hasAttribute('selectable')) {
                for (const row of rows.slice(0, 2)) {
                    await highlight(row.querySelector('[data-table-select]'));
                    await perform('setSelected', [row.dataset.tableRow, true]);
                    await pause(350, signal);
                }
            }
            for (const { el } of dropdowns) {
                await highlight(el.firstElementChild);
                await act(
                    'flowbite-dropdown',
                    el.firstElementChild,
                    'setOpen',
                    [true]
                );
                await pause(350, signal);
                const link = el.querySelector('flowbite-dropdown-content a');
                await highlight(link);
                await act('flowbite-dropdown', el.firstElementChild, 'press', [
                    link.getAttribute('aria-label'),
                ]);
                await act(
                    'flowbite-dropdown',
                    el.firstElementChild,
                    'setOpen',
                    [false]
                );
            }
            if (host.hasAttribute('quantities')) {
                const input = rows[0].querySelector('[data-table-quantity]');
                await highlight(input);
                await perform('setQuantity', [
                    rows[0].dataset.tableRow,
                    Number(input.value) + 1,
                ]);
                await pause(700, signal);
            }
            if (host.hasAttribute('editable')) {
                const trigger = root.querySelector('[data-table-edit]');
                await highlight(trigger);
                await perform('activate', [trigger.dataset.tableAction]);
                const editor = root.querySelector('[data-table-editor]'),
                    form = editor.querySelector('form');
                await pause(350, signal);
                for (const [name, value] of [
                    ['name', 'Alex Morgan'],
                    ['position', 'Product designer'],
                    ['status', 'offline'],
                    ['biography', 'Designing interfaces with Flowbite.'],
                ]) {
                    const input = form.elements.namedItem(name);
                    await highlight(input);
                    await act('flowbite-form', form, 'setValue', [
                        input.id,
                        value,
                    ]);
                }
                await highlight(
                    editor.querySelector('[data-table-editor-close]')
                );
                await perform('closeEditor', []);
            } else {
                const link =
                    root.querySelector('nav [data-table-action="page-2"]') ||
                    root.querySelector('[data-table-action^="edit-"]');
                if (link) {
                    await highlight(link);
                    await perform('activate', [link.dataset.tableAction]);
                }
            }
            await pause(500, signal);
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
