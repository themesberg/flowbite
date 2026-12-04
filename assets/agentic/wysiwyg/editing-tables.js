import { initFlowbite } from 'flowbite';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Table from '@tiptap/extension-table';
import TableCell from '@tiptap/extension-table-cell';
import TableHeader from '@tiptap/extension-table-header';
import TableRow from '@tiptap/extension-table-row';
// Generated from content/plugins/wysiwyg.md; retains the original plugin configuration.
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

    const TipTapExtensionTableCell = TableCell.extend({
        addAttributes() {
            return {
                ...this.parent?.(),
                backgroundColor: {
                    default: null,
                    renderHTML: (attributes) => {
                        if (!attributes.backgroundColor) {
                            return {};
                        }
                        return {
                            style:
                                'background-color: ' +
                                attributes.backgroundColor,
                        };
                    },
                    parseHTML: (element) => {
                        return element.style.backgroundColor.replace(
                            /['"]+/g,
                            ''
                        );
                    },
                },
            };
        },
    });
    if (document.getElementById('wysiwyg-tables-example')) {
        // tip tap editor setup
        const editor = capture(
            new Editor({
                element: document.querySelector('#wysiwyg-tables-example'),
                extensions: [
                    StarterKit,
                    Table.configure({
                        resizable: true,
                    }),
                    TableRow,
                    TableHeader,
                    TableCell,
                    TipTapExtensionTableCell,
                ],
                content:
                    '<p>Understanding global <strong>population growth trends</strong> is essential for analyzing the development and future of nations. Population growth rates provide insights into economic prospects, resource allocation, and potential challenges for countries worldwide.</p><p>Here is an example of population data:</p><div class=tableWrapper><table style=min-width:75px><col><col><col><tr><th colspan=1 rowspan=1><p>Country<th colspan=1 rowspan=1><p>Population<th colspan=1 rowspan=1><p>Growth rate<tr><td colspan=1 rowspan=1><p>United States<td colspan=1 rowspan=1><p>333 million<td colspan=1 rowspan=1><p>0.4%<tr><td colspan=1 rowspan=1><p>China<td colspan=1 rowspan=1><p>1.41 billion<td colspan=1 rowspan=1><p>0%<tr><td colspan=1 rowspan=1><p>Germany<td colspan=1 rowspan=1><p>83.8 million<td colspan=1 rowspan=1><p>0.7%<tr><td colspan=1 rowspan=1><p>India<td colspan=1 rowspan=1><p>1.42 billion<td colspan=1 rowspan=1><p>1.0%<tr><td colspan=1 rowspan=1><p>Brazil<td colspan=1 rowspan=1><p>214 million<td colspan=1 rowspan=1><p>0.6%<tr><td colspan=1 rowspan=1><p>Indonesia<td colspan=1 rowspan=1><p>273 million<td colspan=1 rowspan=1><p>1.1%<tr><td colspan=1 rowspan=1><p>Pakistan<td colspan=1 rowspan=1><p>231 million<td colspan=1 rowspan=1><p>2.0%<tr><td colspan=1 rowspan=1><p>Nigeria<td colspan=1 rowspan=1><p>223 million<td colspan=1 rowspan=1><p>2.5%</table></div><p>Learn more about global population trends from reliable sources like the <a href=https://www.worldpopulationreview.com>World Population Review</a>.</p>',
                editorProps: {
                    attributes: {
                        class: 'format lg:format-lg dark:format-invert focus:outline-none format-blue max-w-none',
                    },
                },
            })
        );

        // set up custom event listeners for the buttons
        document
            .getElementById('addTableButton')
            .addEventListener('click', () => {
                editor
                    .chain()
                    .focus()
                    .insertTable({
                        rows: 3,
                        cols: 3,
                        withHeaderRow: true,
                    })
                    .run();
            });

        // add column before
        document
            .getElementById('addColumnBeforeButton')
            .addEventListener('click', () => {
                editor.chain().focus().addColumnBefore().run();
            });

        // add column after
        document
            .getElementById('addColumnAfterButton')
            .addEventListener('click', () => {
                editor.chain().focus().addColumnAfter().run();
            });

        // remove column
        document
            .getElementById('removeColumnButton')
            .addEventListener('click', () => {
                editor.chain().focus().deleteColumn().run();
            });

        // add row before
        document
            .getElementById('addRowBeforeButton')
            .addEventListener('click', () => {
                editor.chain().focus().addRowBefore().run();
            });

        // add row after
        document
            .getElementById('addRowAfterButton')
            .addEventListener('click', () => {
                editor.chain().focus().addRowAfter().run();
            });

        // remove row
        document
            .getElementById('removeRowButton')
            .addEventListener('click', () => {
                editor.chain().focus().deleteRow().run();
            });

        // delete table
        document
            .getElementById('deleteTableButton')
            .addEventListener('click', () => {
                editor.chain().focus().deleteTable().run();
            });

        // merge cells
        document
            .getElementById('mergeCellsButton')
            .addEventListener('click', () => {
                editor.chain().focus().mergeCells().run();
            });

        // split cells
        document
            .getElementById('splitCellsButton')
            .addEventListener('click', () => {
                editor.chain().focus().splitCell().run();
            });

        // merge or split
        document
            .getElementById('mergeOrSplitButton')
            .addEventListener('click', () => {
                editor.chain().focus().mergeOrSplit().run();
            });

        // toggle header column
        document
            .getElementById('toggleHeaderColumnButton')
            .addEventListener('click', () => {
                editor.chain().focus().toggleHeaderColumn().run();
            });

        // toggle header row
        document
            .getElementById('toggleHeaderRowButton')
            .addEventListener('click', () => {
                editor.chain().focus().toggleHeaderRow().run();
            });

        // toggle header cell
        document
            .getElementById('toggleHeaderCellButton')
            .addEventListener('click', () => {
                editor.chain().focus().toggleHeaderCell().run();
            });
        const cellAttributeModal = FlowbiteInstances.getInstance(
            'Modal',
            'cell-attribute-modal'
        );
        document
            .getElementById('addCellAttributeForm')
            .addEventListener('submit', (e) => {
                e.preventDefault();
                const attributeName =
                    document.getElementById('attribute-name').value;
                const attributeValue =
                    document.getElementById('attribute-value').value;
                if (attributeName && attributeValue) {
                    const result = editor.commands.setCellAttribute(
                        attributeName ? attributeName : '',
                        attributeValue ? attributeValue : ''
                    );
                    document.getElementById('addCellAttributeForm').reset();
                    cellAttributeModal.hide();
                }
            });

        // fix tables
        document
            .getElementById('fixTablesButton')
            .addEventListener('click', () => {
                editor.commands.fixTables();
            });

        // go to previous cell
        document
            .getElementById('previousCellButton')
            .addEventListener('click', () => {
                editor.chain().focus().goToPreviousCell().run();
            });

        // go to the next cell
        document
            .getElementById('nextCellButton')
            .addEventListener('click', () => {
                editor.chain().focus().goToNextCell().run();
            });
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The wysiwyg example could not initialize.');
    return instance;
}
