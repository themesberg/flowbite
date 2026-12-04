import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

// The simple-datatables instance retains its search, sort, filter, and paging UI.
export const flowbiteDatatable = definePrimitive({
    name: 'flowbite-datatable',
    options: { onAction: 'callback' },
    state: () => ({ value: { ready: false } }),
    api: (context) => {
        let table,
            disconnect = () => {};
        const text = (value) => {
            if (typeof value === 'string') {
                const template = document.createElement('template');
                template.innerHTML = value;
                return template.content.textContent.replace(/\s+/g, ' ').trim();
            }
            return String(value ?? '');
        };
        const cellText = (cell) => text(cell.text ?? cell.data);
        const events = [
            'datatable.search',
            'datatable.multisearch',
            'datatable.sort',
            'datatable.page',
            'datatable.perpage',
            'datatable.update',
            'datatable.refresh',
            'datatable.selectrow',
        ];
        const sync = () => {
            if (!table?.data) return;
            context.store.set({
                value: {
                    ready: true,
                    columns: table.data.headings.map((cell, index) => ({
                        index,
                        label: cellText(cell),
                        sortable:
                            table.options.sortable !== false &&
                            table.columns.settings[index]?.sortable !== false,
                        searchable:
                            table.columns.settings[index]?.searchable !== false,
                    })),
                    rows: table.data.data.map((row, index) => ({
                        index,
                        cells: row.cells.map(cellText),
                        selected: row.selected === true,
                    })),
                    visibleRows: (
                        table.pages[table._currentPage - 1] || []
                    ).map((row) => row.index),
                    page: table._currentPage,
                    totalPages: table.totalPages,
                    perPage: table.options.perPage,
                    search: table._searchQueries.map((query) => ({
                        terms: [...query.terms],
                        columns: query.columns ? [...query.columns] : null,
                    })),
                    sort: table.columns._state.sort || null,
                    searchable: table.options.searchable,
                    selectable: table.data.data.some(
                        (row) => typeof row.selected === 'boolean'
                    ),
                },
            });
        };
        const change = (action, args, apply) => {
            if (!table)
                throw new Error('Connect a simple-datatables instance first.');
            if (
                dispatch(
                    context,
                    'onAction',
                    { action, args },
                    { reason: action }
                )
            )
                return;
            apply();
            sync();
        };
        const columnAt = (index) => {
            if (
                !Number.isInteger(index) ||
                index < 0 ||
                index >= (table?.data.headings.length || 0)
            )
                throw new Error(
                    'Choose a column index from the table snapshot.'
                );
        };
        return {
            sync,
            connect: (instance) => {
                disconnect();
                table = instance;
                events.forEach((event) => table.on(event, sync));
                disconnect = () =>
                    events.forEach((event) => table.off(event, sync));
                sync();
            },
            search: (term) => {
                if (typeof term !== 'string' || !table?.options.searchable)
                    throw new Error(
                        'Search is unavailable or the search text is invalid.'
                    );
                change('search', [term], () => {
                    table.wrapperDOM
                        .querySelectorAll(
                            'input.datatable-input:not([data-columns])'
                        )
                        .forEach((input) => {
                            input.value = term;
                        });
                    table.search(term);
                });
            },
            filter: (column, term) => {
                columnAt(column);
                if (
                    typeof term !== 'string' ||
                    !table.options.searchable ||
                    table.columns.settings[column]?.searchable === false
                )
                    throw new Error('Choose a searchable column and text.');
                change('filter', [column, term], () => {
                    table.wrapperDOM
                        .querySelectorAll('input[data-columns]')
                        .forEach((input) => {
                            input.value =
                                input.dataset.columns === `[${column}]`
                                    ? term
                                    : '';
                        });
                    table.search(term, [column]);
                });
            },
            sort: (column, direction) => {
                columnAt(column);
                if (
                    !['asc', 'desc'].includes(direction) ||
                    table.options.sortable === false ||
                    table.columns.settings[column]?.sortable === false
                )
                    throw new Error(
                        'Choose a sortable column and asc or desc.'
                    );
                change('sort', [column, direction], () =>
                    table.columns.sort(column, direction)
                );
            },
            setPage: (page) => {
                if (
                    !Number.isInteger(page) ||
                    page < 1 ||
                    page > (table?.totalPages || 0)
                )
                    throw new Error('Choose an available page.');
                change('setPage', [page], () => table.page(page));
            },
            setPerPage: (count) => {
                if (!Number.isInteger(count) || count < 1 || count > 1000)
                    throw new Error('Choose between 1 and 1000 rows per page.');
                change('setPerPage', [count], () => {
                    table.options.perPage = count;
                    table._currentPage = 1;
                    table.update();
                    const select = table.wrapperDOM.querySelector(
                        'select.datatable-selector'
                    );
                    if (select) select.value = String(count);
                });
            },
            selectRow: (index, selected) => {
                if (
                    !Number.isInteger(index) ||
                    !table?.data.data[index] ||
                    typeof table.data.data[index].selected !== 'boolean' ||
                    typeof selected !== 'boolean'
                )
                    throw new Error(
                        'Choose a selectable row index and a boolean.'
                    );
                change('selectRow', [index, selected], () => {
                    table.data.data[index].selected = selected;
                    table.update();
                });
            },
            bind: () => {
                if (table) {
                    events.forEach((event) => table.on(event, sync));
                    sync();
                }
                return () => disconnect();
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: {
        actions: [
            'search',
            'filter',
            'sort',
            'setPage',
            'setPerPage',
            'selectRow',
        ],
    },
});
createParts(flowbiteDatatable, {
    root: {
        tag: 'flowbite-datatable',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: [
            'connect',
            'sync',
            'search',
            'filter',
            'sort',
            'setPage',
            'setPerPage',
            'selectRow',
        ],
    },
});
