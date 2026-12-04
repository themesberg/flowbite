import { initializeFlowbitePlugin as setup0 } from '../assets/agentic/datatables/default-datatable';
import { initializeFlowbitePlugin as setup1 } from '../assets/agentic/datatables/table-search';
import { initializeFlowbitePlugin as setup2 } from '../assets/agentic/datatables/filtering-data';
import { initializeFlowbitePlugin as setup3 } from '../assets/agentic/datatables/sorting-data';
import { initializeFlowbitePlugin as setup4 } from '../assets/agentic/datatables/table-pagination';
import { initializeFlowbitePlugin as setup5 } from '../assets/agentic/datatables/selecting-rows';
import { initializeFlowbitePlugin as setup6 } from '../assets/agentic/datatables/export-files';
import { startPluginExample } from './docs-plugin-loader';
startPluginExample({
    'datatables/default-datatable': setup0,
    'datatables/table-search': setup1,
    'datatables/filtering-data': setup2,
    'datatables/sorting-data': setup3,
    'datatables/table-pagination': setup4,
    'datatables/selecting-rows': setup5,
    'datatables/export-files': setup6,
});
