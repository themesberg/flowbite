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
        document.getElementById('filter-table') &&
        typeof simpleDatatables.DataTable !== 'undefined'
    ) {
        const dataTable = capture(
            new simpleDatatables.DataTable('#filter-table', {
                tableRender: (_data, table, type) => {
                    if (type === 'print') {
                        return table;
                    }
                    const tHead = table.childNodes[0];
                    const filterHeaders = {
                        nodeName: 'TR',
                        attributes: {
                            class: 'search-filtering-row',
                        },
                        childNodes: tHead.childNodes[0].childNodes.map(
                            (_th, index) => ({
                                nodeName: 'TH',
                                childNodes: [
                                    {
                                        nodeName: 'INPUT',
                                        attributes: {
                                            class: 'datatable-input',
                                            type: 'search',
                                            'data-columns': '[' + index + ']',
                                        },
                                    },
                                ],
                            })
                        ),
                    };
                    tHead.childNodes.push(filterHeaders);
                    return table;
                },
            })
        );
    }
    await Promise.all(pending);
    if (!instance)
        throw new Error('The datatables example could not initialize.');
    return instance;
}
