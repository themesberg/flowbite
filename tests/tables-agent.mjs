import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/tables.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="tables\/([^"]+)"/)[1],
    markup,
}));
const plain = (value) => JSON.parse(JSON.stringify(value));
const snapshot = async (view) =>
    (await view.agent.query({ kind: 'flowbite-table' }))[0];
const act = async (view, action, args) => {
    const table = await snapshot(view);
    const result = await view.agent.act({
        steps: [{ ref: table.ref, action, args }],
    });
    assert.equal(result.ok, true, JSON.stringify(result));
};

for (const { name, markup } of examples) {
    test(`${name}: reads native table data and restores its preview`, async () => {
        const view = await loadPreview('tables', name);
        const vanilla = new JSDOM(markup);
        try {
            const structure = (doc) =>
                [...doc.querySelector('table').querySelectorAll('*')].map(
                    (el) => ({
                        tag: el.localName,
                        class: el.getAttribute('class'),
                        path: el.getAttribute('d'),
                        text: el.textContent.replace(/\s+/g, ' ').trim(),
                    })
                );
            assert.deepEqual(
                structure(view.document),
                structure(vanilla.window.document)
            );
            const initial = await snapshot(view);
            const host = view.document.querySelector('flowbite-table');
            assert.equal(
                initial.value.rows.length,
                vanilla.window.document.querySelectorAll('tbody tr').length
            );
            assert.equal(
                initial.value.columns.length,
                vanilla.window.document.querySelectorAll('thead th').length
            );
            assert.ok(
                initial.value.rows.every(
                    (row) =>
                        row.label &&
                        row.cells.length === initial.value.columns.length
                )
            );
            assert.equal(
                new Set(initial.value.rows.map((row) => row.value)).size,
                initial.value.rows.length
            );
            const features = {
                selectable: ['setSelected', 'setAllSelected'],
                searchable: ['setQuery'],
                sortable: ['sort'],
                quantities: ['setQuantity'],
                actionable: ['activate'],
                editable: ['closeEditor'],
            };
            assert.deepEqual(
                [...initial.actions].sort(),
                Object.entries(features)
                    .filter(([attr]) => host.hasAttribute(attr))
                    .flatMap(([, methods]) => methods)
                    .sort()
            );
            const events = [];
            for (const type of [
                'selectionchange',
                'querychange',
                'sortchange',
                'quantitychange',
                'action',
                'openchange',
            ])
                host.addEventListener(type, (event) =>
                    events.push({
                        type,
                        source: event.detail.source,
                        value: plain(event.detail.value),
                    })
                );
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.deepEqual(
                plain((await snapshot(view)).value),
                plain(initial.value)
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.equal(view.document.querySelector('[modal-backdrop]'), null);
            assert.equal(
                view.document.body.classList.contains('overflow-hidden'),
                false
            );
            assert.ok(events.every((event) => event.source === 'agent'));
            if (host.hasAttribute('searchable'))
                assert.ok(
                    events.some(
                        (event) => event.type === 'querychange' && event.value
                    )
                );
            if (host.hasAttribute('selectable'))
                assert.ok(
                    events.some(
                        (event) =>
                            event.type === 'selectionchange' &&
                            event.value.length === 2
                    )
                );
            if (host.hasAttribute('editable'))
                assert.ok(
                    events.some(
                        (event) =>
                            event.type === 'openchange' && event.value.open
                    )
                );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('selection supports native checkboxes, select all, mixed state, disabled rows, and cancellation', async () => {
    const view = await loadPreview('tables', 'selection');
    try {
        const host = view.document.querySelector('flowbite-table');
        const boxes = [...host.querySelectorAll('[data-table-select]')];
        const all = host.querySelector('[data-table-select-all]');
        boxes[0].click();
        assert.equal((await snapshot(view)).value.selected.length, 1);
        assert.equal(all.indeterminate, true);
        boxes[1].disabled = true;
        await act(view, 'setAllSelected', [true]);
        assert.equal(boxes[1].checked, false);
        assert.equal(all.checked, true);
        assert.equal(all.indeterminate, false);
        const cancel = (event) => event.preventDefault();
        host.addEventListener('selectionchange', cancel);
        boxes[0].click();
        assert.equal(boxes[0].checked, true);
        await act(view, 'setAllSelected', [false]);
        assert.equal(boxes[0].checked, true);
        host.removeEventListener('selectionchange', cancel);
        all.click();
        assert.equal((await snapshot(view)).value.selected.length, 0);
    } finally {
        view.close();
    }
});

test('search reflects visible rows, supports native typing, and can be canceled', async () => {
    const view = await loadPreview('tables', 'search');
    try {
        const host = view.document.querySelector('flowbite-table');
        const field = host.querySelector('[data-table-search]');
        await act(view, 'setQuery', ['Microsoft Surface Pro']);
        assert.equal((await snapshot(view)).value.rows.length, 1);
        field.value = 'no matching record';
        field.dispatchEvent(new view.window.Event('input', { bubbles: true }));
        assert.equal((await snapshot(view)).value.rows.length, 0);
        const cancel = (event) => event.preventDefault();
        host.addEventListener('querychange', cancel);
        await act(view, 'setQuery', ['Apple']);
        assert.equal(field.value, 'no matching record');
        host.removeEventListener('querychange', cancel);
        await act(view, 'setQuery', ['']);
        assert.equal((await snapshot(view)).value.rows.length, 6);
    } finally {
        view.close();
    }
});

test('sorting compares prices numerically and preserves stable row identities and column state', async () => {
    const view = await loadPreview('tables', 'sortable');
    try {
        const initial = await snapshot(view);
        await act(view, 'sort', ['price', 'ascending']);
        const sorted = await snapshot(view);
        assert.deepEqual(
            Array.from(sorted.value.rows, (row) => row.cells[3].value),
            ['$99', '$1999', '$2999']
        );
        assert.equal(sorted.value.columns[3].sort, 'ascending');
        assert.deepEqual(
            Array.from(sorted.value.rows, (row) => row.value).sort(),
            Array.from(initial.value.rows, (row) => row.value).sort()
        );
        view.document.querySelector('[data-table-sort="price"]').click();
        assert.equal(
            (await snapshot(view)).value.columns[3].sort,
            'descending'
        );
        const row = view.document.querySelector('tbody tr');
        row.cells[1].textContent = 'Midnight';
        await turn();
        assert.equal(
            (await snapshot(view)).value.rows[0].cells[1].value,
            'Midnight'
        );
    } finally {
        view.close();
    }
});

test('quantity inputs keep native increment and decrement working, reject invalid values, and cancel changes', async () => {
    const view = await loadPreview('tables', 'products');
    try {
        const host = view.document.querySelector('flowbite-table');
        const row = host.querySelector('tbody tr'),
            input = row.querySelector('input');
        row.querySelector('[data-table-increment]').click();
        assert.equal(input.value, '13');
        await act(view, 'setQuantity', [row.dataset.tableRow, 3]);
        row.querySelector('[data-table-decrement]').click();
        assert.equal(input.value, '2');
        const current = await snapshot(view);
        const result = await view.agent.act({
            steps: [
                {
                    ref: current.ref,
                    action: 'setQuantity',
                    args: [row.dataset.tableRow, -1],
                },
            ],
        });
        assert.equal(result.ok, false);
        host.addEventListener('quantitychange', (event) =>
            event.preventDefault()
        );
        await act(view, 'setQuantity', [row.dataset.tableRow, 9]);
        assert.equal(input.value, '2');
    } finally {
        view.close();
    }
});

test('editor opens the requested user, supports keyboard closure, cancelable actions, and abort restoration', async () => {
    const view = await loadPreview('tables', 'modal');
    try {
        const host = view.document.querySelector('flowbite-table');
        const links = [...host.querySelectorAll('[data-table-edit]')];
        const editor = host.querySelector('[data-table-editor]');
        await act(view, 'activate', [links[1].dataset.tableAction]);
        assert.equal(
            editor.querySelector('[name="name"]').value,
            'Bonnie Green'
        );
        assert.equal(editor.getAttribute('aria-modal'), 'true');
        view.document.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal((await snapshot(view)).value.editor.open, false);
        assert.equal(view.document.activeElement, links[1]);
        const cancel = (event) => event.preventDefault();
        host.addEventListener('action', cancel);
        await act(view, 'activate', [links[0].dataset.tableAction]);
        assert.equal((await snapshot(view)).value.editor.open, false);
        host.removeEventListener('action', cancel);
        const before = plain((await snapshot(view)).value);
        const controller = new view.window.AbortController();
        host.addEventListener('openchange', () => controller.abort(), {
            once: true,
        });
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(controller.signal.aborted, true);
        assert.deepEqual(plain((await snapshot(view)).value), before);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});
