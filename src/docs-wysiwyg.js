import { initializeFlowbitePlugin as setup0 } from '../assets/agentic/wysiwyg/default-text-editor';
import { initializeFlowbitePlugin as setup1 } from '../assets/agentic/wysiwyg/text-formatting';
import { initializeFlowbitePlugin as setup2 } from '../assets/agentic/wysiwyg/text-alignment';
import { initializeFlowbitePlugin as setup3 } from '../assets/agentic/wysiwyg/typography-elements';
import { initializeFlowbitePlugin as setup4 } from '../assets/agentic/wysiwyg/configuring-links';
import { initializeFlowbitePlugin as setup5 } from '../assets/agentic/wysiwyg/using-images';
import { initializeFlowbitePlugin as setup6 } from '../assets/agentic/wysiwyg/adding-videos';
import { initializeFlowbitePlugin as setup7 } from '../assets/agentic/wysiwyg/editing-tables';
import { initializeFlowbitePlugin as setup8 } from '../assets/agentic/wysiwyg/undo-and-redo';
import { initializeFlowbitePlugin as setup9 } from '../assets/agentic/wysiwyg/exporting-data';
import { startPluginExample } from './docs-plugin-loader';
startPluginExample({
    'wysiwyg/default-text-editor': setup0,
    'wysiwyg/text-formatting': setup1,
    'wysiwyg/text-alignment': setup2,
    'wysiwyg/typography-elements': setup3,
    'wysiwyg/configuring-links': setup4,
    'wysiwyg/using-images': setup5,
    'wysiwyg/adding-videos': setup6,
    'wysiwyg/editing-tables': setup7,
    'wysiwyg/undo-and-redo': setup8,
    'wysiwyg/exporting-data': setup9,
});
