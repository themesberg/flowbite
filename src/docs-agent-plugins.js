import '../assets/agentic/wysiwyg/editor';
import '../assets/agentic/charts/chart';
import '../assets/agentic/datatables/datatable';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
import { createHighlighter } from './docs-agent-highlight';
import { createChartHover } from './docs-agent-chart-hover';

const pause = (milliseconds, signal) =>
    new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const done = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', done);
            resolve();
        };
        const timer = setTimeout(done, milliseconds);
        signal.addEventListener('abort', done, { once: true });
    });

export async function createPluginSimulation(wrapper) {
    const instance = await window.docsPluginReady;
    if (!instance) throw new Error('The native plugin did not initialize.');
    const kind = wrapper.dataset.agenticComponent;
    const tag = { wysiwyg: 'editor', charts: 'chart', datatables: 'datatable' }[
        kind
    ];
    const host = wrapper.querySelector(`flowbite-${tag}`);
    host.api.connect(instance);
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const highlighter = createHighlighter();
        const focus = document.activeElement;
        const scroll = [window.scrollX, window.scrollY];
        const entries = await agent.query({ kind: `flowbite-${tag}` });
        const entry = entries.find(
            (item) => elementOf(item.ref) === host.firstElementChild
        );
        if (!entry || signal.aborted) {
            highlighter.destroy();
            return;
        }
        const highlight = async (target) => {
            if (!target || signal.aborted) return;
            highlighter.select(target, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        const act = async (action, args) => {
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || `Unable to ${action}.`
                );
            await pause(550, signal);
        };
        const cleanups = [];
        let restored = false;
        const restore = () => {
            if (restored) return;
            restored = true;
            highlighter.clear();
            cleanups.reverse().forEach((cleanup) => cleanup());
            host.api.sync();
            if (focus?.isConnected && focus !== document.body)
                focus.focus({ preventScroll: true });
            window.scrollTo(...scroll);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            if (kind === 'wysiwyg') {
                const editor = instance;
                const state = editor.state;
                const area = editor.view.dom;
                const style = area.getAttribute('style');
                // Formatting and inserted media can scroll inside the existing editor.
                area.style.height = `${area.getBoundingClientRect().height}px`;
                area.style.overflowY = 'auto';
                const top = area.scrollTop;
                cleanups.push(() => {
                    editor.view.updateState(state);
                    if (style === null) area.removeAttribute('style');
                    else area.setAttribute('style', style);
                    area.scrollTop = top;
                    for (const modal of Object.values(
                        window.FlowbiteInstances?.getInstances('Modal') || {}
                    ))
                        modal.hide();
                    for (const dropdown of Object.values(
                        window.FlowbiteInstances?.getInstances('Dropdown') || {}
                    ))
                        dropdown.hide();
                });
                await highlight(area.querySelector('p') || area);
                await act('selectText', [
                    1,
                    Math.min(9, state.doc.content.size),
                ]);
                if (!signal.aborted) area.focus({ preventScroll: true });
                const press = async (selector, showResult = true) => {
                    const button = host.querySelector(selector);
                    if (!button || signal.aborted) return;
                    await highlight(button);
                    await act('activate', [button.dataset.pluginControl]);
                    if (showResult)
                        await highlight(
                            area.querySelector('p, h2, li, table') || area
                        );
                };
                const name = wrapper.dataset.pluginExample.split('/')[1];
                if (name === 'text-alignment') {
                    await press('#toggleCenterAlignButton');
                    await press('#toggleRightAlignButton');
                    await press('#toggleLeftAlignButton');
                } else if (name === 'typography-elements') {
                    await press('#typographyDropdownButton', false);
                    await press('[data-heading-level="2"]');
                    await press('#toggleListButton');
                } else if (name === 'configuring-links') {
                    // This example's add-link button opens a browser prompt.
                    // Supply the sample link through the bridge, then use its
                    // native remove-link control to demonstrate the toolbar.
                    await act('format', [
                        'setLink',
                        { href: 'https://flowbite.com/docs/' },
                    ]);
                    await highlight(area.querySelector('a'));
                    await press('#removeLinkButton');
                } else if (name === 'using-images') {
                    await act('format', [
                        'setImage',
                        {
                            src: '/docs/images/examples/image-1.jpg',
                            alt: 'Sample image',
                        },
                    ]);
                    await highlight(area.querySelector('img') || area);
                } else if (name === 'adding-videos') {
                    // Read the video command through the bridge and open its native configuration form.
                    await press(
                        '[data-modal-toggle="advanced-video-modal"]',
                        false
                    );
                    await highlight(
                        host.querySelector('#advanced-video-modal form')
                    );
                } else if (name === 'editing-tables') {
                    await press('#addTableButton');
                    await highlight(area.querySelector('table'));
                    await press('#addColumnAfterButton');
                    await press('#addRowAfterButton');
                } else if (name === 'exporting-data') {
                    await press('#toggleHTMLButton', false);
                    await highlight(host.querySelector('#sourceCode'));
                } else if (name === 'undo-and-redo') {
                    await act('insertText', ['Flowbite']);
                    await press('#toggleUndoButton');
                    await press('#toggleRedoButton');
                } else {
                    await press('#toggleBoldButton');
                    await press('#toggleItalicButton');
                    await press('#toggleUnderlineButton');
                }
                await pause(500, signal);
            } else if (kind === 'charts') {
                const chart = instance;
                const original = entry.value;
                const hover = createChartHover(chart, highlighter);
                cleanups.push(() => {
                    for (const series of original.series) {
                        if (original.canToggleSeries) {
                            const current =
                                !chart.w.globals.collapsedSeriesIndices.includes(
                                    series.index
                                );
                            if (current !== series.visible)
                                (series.visible
                                    ? chart.showSeries
                                    : chart.hideSeries
                                ).call(chart, series.name);
                        }
                    }
                    if (original.canSelectPoint) {
                        chart.w.globals.selectedDataPoints.forEach(
                            (points, index) => {
                                const before =
                                    original.selectedPoints.find(
                                        (point) => point.index === index
                                    )?.points || [];
                                const different = new Set([
                                    ...(points || []),
                                    ...before,
                                ]);
                                different.forEach((point) => {
                                    if (
                                        (points || []).includes(point) !==
                                        before.includes(point)
                                    )
                                        chart.toggleDataPointSelection(
                                            index,
                                            chart.w.globals.axisCharts
                                                ? point
                                                : undefined
                                        );
                                });
                            }
                        );
                    }
                });
                cleanups.push(hover.clear);
                await highlight(host.querySelector('.apexcharts-svg'));
                const series = [
                    ...host.querySelectorAll('.apexcharts-series'),
                ].filter((el) => el.getBoundingClientRect().width > 0);
                for (const point of hover.points) {
                    if (signal.aborted) break;
                    hover.show(point);
                    // Allow the native tooltip's throttled handler to settle.
                    await pause(150, signal);
                    await pause(650, signal);
                }
                hover.clear();
                if (original.canSelectPoint) {
                    await act('selectDataPoint', [0, 0]);
                    await highlight(
                        host.querySelector('.apexcharts-selected') || series[0]
                    );
                }
                if (original.canToggleSeries) {
                    await highlight(
                        host.querySelector('.apexcharts-legend-series') ||
                            series[0]
                    );
                    await act('setSeriesVisible', [0, false]);
                    await act('setSeriesVisible', [0, true]);
                } else
                    await highlight(
                        series[1] ||
                            host.querySelector(
                                '.apexcharts-datalabels-group'
                            ) ||
                            series[0]
                    );
            } else {
                const table = instance;
                const containerStyle = table.containerDOM.getAttribute('style');
                table.containerDOM.style.height = `${
                    table.containerDOM.getBoundingClientRect().height
                }px`;
                table.containerDOM.style.overflowY = 'auto';
                const originalRows = [...table.data.data];
                const selected = originalRows.map((row) => row.selected);
                const queries = table._searchQueries.map((query) => ({
                    terms: [...query.terms],
                    columns: query.columns && [...query.columns],
                }));
                const sort = structuredClone(table.columns._state);
                const page = table._currentPage,
                    perPage = table.options.perPage;
                const inputs = [
                    ...table.wrapperDOM.querySelectorAll('input,select'),
                ].map((input) => [input, input.value]);
                cleanups.push(() => {
                    table.data.data = originalRows;
                    originalRows.forEach((row, i) => {
                        if (typeof selected[i] === 'boolean')
                            row.selected = selected[i];
                    });
                    table.columns._state = sort;
                    table.options.perPage = perPage;
                    table.multiSearch(queries);
                    table.update();
                    if (page > 1) table.page(page);
                    if (containerStyle === null)
                        table.containerDOM.removeAttribute('style');
                    else
                        table.containerDOM.setAttribute(
                            'style',
                            containerStyle
                        );
                    inputs.forEach(([input, value]) => {
                        if (input.isConnected) input.value = value;
                    });
                });
                await highlight(table.dom.querySelector('thead'));
                const value = entry.value;
                const name = wrapper.dataset.pluginExample.split('/')[1];
                if (value.searchable && value.rows[0]) {
                    const text = value.rows[0].cells[0].split(' ')[0];
                    const filter = name === 'filtering-data';
                    await highlight(
                        table.wrapperDOM.querySelector(
                            filter
                                ? 'input[data-columns]'
                                : '.datatable-search input'
                        )
                    );
                    await act(
                        filter ? 'filter' : 'search',
                        filter ? [0, text] : [text]
                    );
                    await highlight(table.dom.querySelector('tbody tr'));
                    await act('search', ['']);
                }
                const column = value.columns.find((column) => column.sortable);
                if (column) {
                    await highlight(
                        table.dom.querySelector(
                            `thead th:nth-child(${column.index + 1})`
                        )
                    );
                    await act('sort', [column.index, 'desc']);
                }
                if (value.selectable) {
                    await highlight(table.dom.querySelector('tbody tr'));
                    await act('selectRow', [
                        table.pages[table._currentPage - 1][0].index,
                        true,
                    ]);
                }
                if (table.totalPages > 1) {
                    await highlight(
                        table.wrapperDOM.querySelector('.datatable-pagination')
                    );
                    await act('setPage', [2]);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            highlighter.destroy();
        }
    };
}
