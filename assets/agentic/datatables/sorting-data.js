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
        document.getElementById('sorting-table') &&
        typeof simpleDatatables.DataTable !== 'undefined'
    ) {
        const dataTable = capture(
            new simpleDatatables.DataTable('#sorting-table', {
                searchable: false,
                perPageSelect: false,
                sortable: true,
            })
        );
    }
    await Promise.all(pending);
    if (!instance)
        throw new Error('The datatables example could not initialize.');
    return instance;
}
