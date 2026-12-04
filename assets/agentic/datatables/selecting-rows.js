import { initFlowbite, Dropdown } from 'flowbite';
import * as simpleDatatables from 'simple-datatables';

// Generated from content/plugins/datatables.md; retains the original plugin configuration.
export async function initializeFlowbitePlugin({
    connect,
    preview = false,
} = {}) {
    initFlowbite();
    let instance;
    const pending = [];
    const capture = (value) => {
        instance = value;
        connect?.(value);
        return value;
    };

    if (
        document.getElementById('selection-table') &&
        typeof simpleDatatables.DataTable !== 'undefined'
    ) {
        let multiSelect = true;
        let rowNavigation = false;
        let table = null;
        const resetTable = function () {
            if (table) {
                table.destroy();
            }
            const options = {
                rowRender: (row, tr, _index) => {
                    if (!tr.attributes) {
                        tr.attributes = {};
                    }
                    if (!tr.attributes.class) {
                        tr.attributes.class = '';
                    }
                    if (row.selected) {
                        tr.attributes.class += ' selected';
                    } else {
                        tr.attributes.class = tr.attributes.class.replace(
                            ' selected',
                            ''
                        );
                    }
                    return tr;
                },
            };
            if (rowNavigation) {
                options.rowNavigation = true;
                options.tabIndex = 1;
            }
            table = capture(
                new simpleDatatables.DataTable('#selection-table', options)
            );

            // Mark all rows as unselected
            table.data.data.forEach((data) => {
                data.selected = false;
            });
            table.on('datatable.selectrow', (rowIndex, event) => {
                event.preventDefault();
                const row = table.data.data[rowIndex];
                if (row.selected) {
                    row.selected = false;
                } else {
                    if (!multiSelect) {
                        table.data.data.forEach((data) => {
                            data.selected = false;
                        });
                    }
                    row.selected = true;
                }
                table.update();
            });
        };

        // Row navigation makes no sense on mobile, so we deactivate it and hide the checkbox.
        const isMobile = window.matchMedia('(any-pointer:coarse)').matches;
        if (isMobile) {
            rowNavigation = false;
        }
        resetTable();
    }
    await Promise.all(pending);
    if (!instance)
        throw new Error('The datatables example could not initialize.');
    return instance;
}
