import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { Modal } from 'flowbite';

// Keep native table semantics and controls. Feature attributes opt into actions.
export const flowbiteTable = definePrimitive({
    name: 'flowbite-table',
    options: {
        selectable: 'boolean',
        searchable: 'boolean',
        sortable: 'boolean',
        actionable: 'boolean',
        quantities: 'boolean',
        editable: 'boolean',
        onSelectionChange: 'callback',
        onQueryChange: 'callback',
        onSortChange: 'callback',
        onQuantityChange: 'callback',
        onAction: 'callback',
        onOpenChange: 'callback',
    },
    state: () => ({ value: {} }),
    api: (context) => {
        let root, table, search, editor, modal, returnFocus;
        let editing = null;
        const options = context.options();
        const text = (el) =>
            (el?.textContent || '').replace(/\s+/g, ' ').trim();
        const owned = (selector) =>
            [...(root?.querySelectorAll(selector) || [])].filter(
                (el) => el.closest('flowbite-table') === root.parentElement
            );
        const rows = () =>
            [...(table?.tBodies || [])].flatMap((body) => [...body.rows]);
        const columns = () => [...(table?.tHead?.rows[0]?.cells || [])];
        const disabled = (el) =>
            el.matches(':disabled') ||
            el.getAttribute('aria-disabled') === 'true';
        const available = (el) =>
            !disabled(el) && !el.closest('[hidden],.hidden') && !el.readOnly;
        const label = (row) =>
            row.getAttribute('aria-label') ||
            text(row.querySelector('[data-table-label]'));
        const cellValue = (cell) => {
            const input = cell.querySelector('input');
            if (input)
                return input.type === 'checkbox' ? input.checked : input.value;
            const copy = cell.cloneNode(true);
            copy.querySelectorAll('svg, .sr-only').forEach((el) => el.remove());
            return (
                text(copy) ||
                [...cell.querySelectorAll('img')]
                    .map((img) => img.alt)
                    .join(', ')
            );
        };
        const getItems = () =>
            rows()
                .filter((row) => !row.hidden)
                .map((row) => ({
                    value: row.dataset.tableRow,
                    label: label(row),
                    selected:
                        row.querySelector('[data-table-select]')?.checked ??
                        false,
                    cells: [...row.cells].map((cell, index) => ({
                        column: columns()[index]?.dataset.tableColumn,
                        label:
                            columns()[index]?.getAttribute('aria-label') ||
                            text(columns()[index]),
                        value: cellValue(cell),
                    })),
                }));
        const actions = () =>
            owned('[data-table-action]').map((el) => ({
                value: el.dataset.tableAction,
                label: el.getAttribute('aria-label') || text(el),
                row: el.closest('[data-table-row]')?.dataset.tableRow || null,
                href: el.getAttribute('href'),
                disabled: !available(el),
            }));
        const rowFor = (id) => {
            const matches = rows().filter((row) => row.dataset.tableRow === id);
            if (matches.length !== 1 || matches[0].hidden)
                throw new Error(
                    'Choose a visible row ID from the table snapshot.'
                );
            return matches[0];
        };
        const selectable = () => owned('[data-table-select]').filter(available);
        const selected = () =>
            owned('[data-table-select]')
                .filter((input) => input.checked)
                .map((input) => input.closest('tr').dataset.tableRow);
        const sync = () => {
            const boxes = selectable(),
                all = root.querySelector('[data-table-select-all]');
            if (all) {
                const count = boxes.filter((box) => box.checked).length;
                all.checked = boxes.length > 0 && count === boxes.length;
                all.indeterminate = count > 0 && count < boxes.length;
            }
            context.store.set({
                value: {
                    columns: columns().map((cell) => ({
                        value: cell.dataset.tableColumn,
                        label: cell.getAttribute('aria-label') || text(cell),
                        sort: cell.getAttribute('aria-sort') || 'none',
                    })),
                    rows: getItems(),
                    selected: selected(),
                    caption: text(table.caption),
                    footer: table.tFoot
                        ? [...table.tFoot.rows].map((row) =>
                              [...row.cells].map(cellValue)
                          )
                        : [],
                    query: search?.value || '',
                    actions: actions(),
                    pagination: root.querySelector('nav')
                        ? {
                              current: text(
                                  root.querySelector(
                                      'nav [aria-current="page"]'
                                  )
                              ),
                              summary: text(
                                  root.querySelector(
                                      '[data-table-page-summary]'
                                  )
                              ),
                          }
                        : null,
                    editor: modal
                        ? { open: modal.isVisible(), row: editing }
                        : null,
                },
            });
        };
        const emit = (name, value, event) =>
            !dispatch(context, name, value, {
                reason: 'control-change',
                event,
            });
        const changeSelection = (ids, event) => {
            if (!emit('onSelectionChange', ids, event)) return false;
            owned('[data-table-select]').forEach((input) => {
                input.checked = ids.includes(
                    input.closest('tr').dataset.tableRow
                );
            });
            sync();
            return true;
        };
        const setSelected = (id, checked, event) => {
            const input = rowFor(id).querySelector('[data-table-select]');
            if (!input || !available(input) || typeof checked !== 'boolean')
                throw new Error(
                    'Choose an enabled row checkbox and a boolean value.'
                );
            const ids = new Set(selected());
            checked ? ids.add(id) : ids.delete(id);
            changeSelection([...ids], event);
        };
        const setAllSelected = (checked, event) => {
            if (
                typeof checked !== 'boolean' ||
                !available(root.querySelector('[data-table-select-all]'))
            )
                throw new Error(
                    'Use an enabled select-all checkbox and a boolean value.'
                );
            const ids = new Set(selected());
            selectable().forEach((box) => {
                const id = box.closest('tr').dataset.tableRow;
                checked ? ids.add(id) : ids.delete(id);
            });
            changeSelection([...ids], event);
        };
        const filter = () => {
            const query = search?.value.trim().toLocaleLowerCase() || '';
            rows().forEach((row) => {
                row.hidden = !text(row).toLocaleLowerCase().includes(query);
            });
        };
        const setQuery = (query, event) => {
            if (!search || !available(search) || typeof query !== 'string')
                throw new Error(
                    'Use an enabled search field and a text query.'
                );
            if (emit('onQueryChange', query, event)) search.value = query;
            else search.value = context.store.get().value.query;
            filter();
            sync();
        };
        const sort = (id, direction, event) => {
            const column = columns().find(
                (cell) => cell.dataset.tableColumn === id
            );
            const trigger = column?.querySelector('[data-table-sort]');
            if (
                !trigger ||
                !available(trigger) ||
                !['ascending', 'descending'].includes(direction)
            )
                throw new Error(
                    'Choose a sortable column and ascending or descending.'
                );
            if (!emit('onSortChange', { column: id, direction }, event)) return;
            const index = column.cellIndex;
            const value = (row) => String(cellValue(row.cells[index]));
            const compare = (a, b) => {
                const left = value(a),
                    right = value(b);
                const numeric = (str) => Number(str.replace(/[$,]/g, ''));
                const result = column.hasAttribute('data-table-numeric')
                    ? numeric(left) - numeric(right)
                    : left.localeCompare(right, undefined, {
                          numeric: true,
                          sensitivity: 'base',
                      });
                return direction === 'ascending' ? result : -result;
            };
            for (const body of table.tBodies)
                [...body.rows].sort(compare).forEach((row) => body.append(row));
            columns().forEach((cell) => {
                if (cell.querySelector('[data-table-sort]'))
                    cell.setAttribute(
                        'aria-sort',
                        cell === column ? direction : 'none'
                    );
            });
            sync();
        };
        const setQuantity = (id, value, event) => {
            const input = rowFor(id).querySelector('[data-table-quantity]');
            if (
                !input ||
                !available(input) ||
                !Number.isSafeInteger(value) ||
                value < 0
            )
                throw new Error(
                    'Use an enabled quantity field and a non-negative integer.'
                );
            if (emit('onQuantityChange', { row: id, value }, event))
                input.value = String(value);
            else
                input.value = String(
                    context.store
                        .get()
                        .value.rows.find((row) => row.value === id).cells[
                        input.closest('td').cellIndex
                    ].value
                );
            sync();
        };
        const closeEditor = (event) => {
            if (
                !modal ||
                !emit('onOpenChange', { open: false, row: editing }, event)
            )
                return;
            modal.hide();
            sync();
            returnFocus?.focus({ preventScroll: true });
        };
        const openEditor = (row, trigger, event) => {
            if (
                !emit(
                    'onOpenChange',
                    { open: true, row: row.dataset.tableRow },
                    event
                )
            )
                return;
            editing = row.dataset.tableRow;
            returnFocus = trigger;
            const name = editor.querySelector('[name="name"]');
            const position = editor.querySelector('[name="position"]');
            const status = editor.querySelector('[name="status"]');
            name.value = label(row);
            position.value = text(
                row.querySelector('[data-table-cell="position"]')
            );
            status.value = text(
                row.querySelector('[data-table-cell="status"]')
            ).toLowerCase();
            editor.querySelector('flowbite-form').api.sync();
            modal.show();
            sync();
            editor.focus({ preventScroll: true });
        };
        const api = {
            getItems,
            sync,
            ...(options.selectable ? { setSelected, setAllSelected } : {}),
            ...(options.searchable ? { setQuery } : {}),
            ...(options.sortable ? { sort } : {}),
            ...(options.quantities ? { setQuantity } : {}),
            ...(options.editable ? { closeEditor } : {}),
            ...(options.actionable
                ? {
                      activate: (id) => {
                          const matches = owned('[data-table-action]').filter(
                              (el) => el.dataset.tableAction === id
                          );
                          if (matches.length !== 1 || !available(matches[0]))
                              throw new Error(
                                  'Choose an enabled action ID from the table snapshot.'
                              );
                          matches[0].click();
                      },
                  }
                : {}),
            restoreEditor: (open, row) => {
                if (!modal) return;
                editing = row;
                if (open !== modal.isVisible())
                    open ? modal.show() : modal.hide();
                sync();
            },
            bind: (element) => {
                root = element;
                table = root.querySelector('table');
                search = root.querySelector('[data-table-search]');
                editor = root.querySelector('[data-table-editor]');
                if (editor) modal = new Modal(editor, { closable: false });
                const onClick = (event) => {
                    if (event.defaultPrevented) return;
                    const target = event.target.closest('a,button');
                    if (!target || !root.contains(target)) return;
                    if (target.hasAttribute('data-table-action')) {
                        if (
                            !available(target) ||
                            !emit(
                                'onAction',
                                actions().find(
                                    (item) =>
                                        item.value ===
                                        target.dataset.tableAction
                                ),
                                event
                            )
                        ) {
                            event.preventDefault();
                            return;
                        }
                        if (target.hasAttribute('data-table-edit')) {
                            event.preventDefault();
                            openEditor(target.closest('tr'), target, event);
                        }
                    } else if (target.hasAttribute('data-table-sort')) {
                        event.preventDefault();
                        const column = target.closest('th');
                        sort(
                            column.dataset.tableColumn,
                            column.getAttribute('aria-sort') === 'ascending'
                                ? 'descending'
                                : 'ascending',
                            event
                        );
                    } else if (
                        target.hasAttribute('data-table-increment') ||
                        target.hasAttribute('data-table-decrement')
                    ) {
                        const row = target.closest('tr'),
                            input = row.querySelector('[data-table-quantity]');
                        if (available(target) && available(input))
                            setQuantity(
                                row.dataset.tableRow,
                                Math.max(
                                    0,
                                    (Number(input.value) || 0) +
                                        (target.hasAttribute(
                                            'data-table-increment'
                                        )
                                            ? 1
                                            : -1)
                                ),
                                event
                            );
                    } else if (target.hasAttribute('data-table-editor-close'))
                        closeEditor(event);
                };
                const onInput = (event) => {
                    if (event.target === search) setQuery(search.value, event);
                    if (event.target.hasAttribute('data-table-quantity')) {
                        const input = event.target;
                        setQuantity(
                            input.closest('tr').dataset.tableRow,
                            Number(input.value.replace(/\D/g, '')) || 0,
                            event
                        );
                    }
                };
                const onChange = (event) => {
                    const input = event.target;
                    if (
                        !input.matches(
                            '[data-table-select],[data-table-select-all]'
                        )
                    )
                        return;
                    const checked = input.checked;
                    const previous = context.store.get().value.selected;
                    owned('[data-table-select]').forEach((box) => {
                        box.checked = previous.includes(
                            box.closest('tr').dataset.tableRow
                        );
                    });
                    if (input.hasAttribute('data-table-select-all'))
                        setAllSelected(checked, event);
                    else
                        setSelected(
                            input.closest('tr').dataset.tableRow,
                            checked,
                            event
                        );
                    sync();
                };
                const onKey = (event) => {
                    if (!modal?.isVisible()) return;
                    if (event.key === 'Escape') {
                        event.preventDefault();
                        closeEditor(event);
                    }
                    if (event.key === 'Tab') {
                        const fields = [
                            ...editor.querySelectorAll(
                                'a[href],button,input,textarea,select,[tabindex]'
                            ),
                        ].filter(
                            (el) =>
                                available(el) &&
                                el.tabIndex >= 0 &&
                                el.getClientRects().length
                        );
                        const active = editor.ownerDocument.activeElement,
                            first = fields[0],
                            last = fields.at(-1);
                        if (
                            event.shiftKey &&
                            (active === first || !fields.includes(active))
                        ) {
                            event.preventDefault();
                            last?.focus();
                        } else if (
                            !event.shiftKey &&
                            (active === last || !fields.includes(active))
                        ) {
                            event.preventDefault();
                            first?.focus();
                        }
                    }
                };
                const backdrop = (event) => {
                    if (event.target === editor) closeEditor(event);
                };
                root.addEventListener('click', onClick);
                root.addEventListener('input', onInput);
                root.addEventListener('change', onChange);
                root.ownerDocument.addEventListener('keydown', onKey);
                editor?.addEventListener('click', backdrop);
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'aria-label',
                        'aria-sort',
                        'aria-current',
                        'disabled',
                        'readonly',
                        'aria-disabled',
                        'hidden',
                        'data-table-row',
                        'data-table-column',
                        'data-table-action',
                    ],
                });
                sync();
                return () => {
                    observer.disconnect();
                    root.removeEventListener('click', onClick);
                    root.removeEventListener('input', onInput);
                    root.removeEventListener('change', onChange);
                    root.ownerDocument.removeEventListener('keydown', onKey);
                    editor?.removeEventListener('click', backdrop);
                    if (modal?.isVisible()) modal.hide();
                    modal?.destroyAndRemoveInstance();
                };
            },
        };
        return api;
    },
    slots: (slot) => ({
        root: slot({ bind: (el, part) => part.api.bind(el) }),
    }),
    agent: {
        actions: [
            'setSelected',
            'setAllSelected',
            'setQuery',
            'sort',
            'setQuantity',
            'activate',
            'closeEditor',
        ],
        // Keep rows in value. UI SDK resolves item labels to IDs for every
        // string action argument, which would turn a search term into a row ID.
    },
});

createParts(flowbiteTable, {
    root: {
        tag: 'flowbite-table',
        display: 'contents',
        target: (el) => el.firstElementChild,
        api: [
            'getItems',
            'sync',
            'setSelected',
            'setAllSelected',
            'setQuery',
            'sort',
            'setQuantity',
            'activate',
            'closeEditor',
            'restoreEditor',
        ],
    },
});
