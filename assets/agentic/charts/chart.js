import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

// ApexCharts keeps its original renderer, options, legend, and tooltip behavior.
export const flowbiteChart = definePrimitive({
    name: 'flowbite-chart',
    options: { onAction: 'callback' },
    state: () => ({ value: { ready: false } }),
    api: (context) => {
        let chart, root, observer;
        const sync = () => {
            if (!chart?.w) return;
            const { config, globals } = chart.w;
            const axis = globals.axisCharts;
            context.store.set({
                value: {
                    ready: true,
                    type: config.chart.type,
                    labels: axis
                        ? config.xaxis.categories.length
                            ? config.xaxis.categories
                            : globals.labels
                        : config.labels,
                    series: config.series.map((series, index) => ({
                        index,
                        name: axis
                            ? series.name || `Series ${index + 1}`
                            : config.labels[index] || `Series ${index + 1}`,
                        data: axis
                            ? globals.collapsedSeries.find(
                                  (item) => item.index === index
                              )?.data || series.data
                            : series,
                        visible:
                            !globals.collapsedSeriesIndices.includes(index),
                    })),
                    selectedPoints: globals.selectedDataPoints
                        .map((points, index) => ({
                            index,
                            points: [...(points || [])],
                        }))
                        .filter((item) => item.points.length),
                    canToggleSeries: axis && config.series.length > 1,
                    canSelectPoint: ['bar', 'pie', 'donut'].includes(
                        config.chart.type
                    ),
                },
            });
        };
        const change = (action, args, apply) => {
            if (!chart?.w)
                throw new Error(
                    'Connect a rendered ApexCharts instance first.'
                );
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
        const seriesAt = (index) => {
            if (
                !Number.isInteger(index) ||
                index < 0 ||
                index >= (chart?.w.config.series.length || 0)
            )
                throw new Error(
                    'Choose a series index from the chart snapshot.'
                );
            return chart.w.config.series[index];
        };
        return {
            sync,
            connect: (instance) => {
                chart = instance;
                sync();
            },
            setSeriesVisible: (index, visible) => {
                const series = seriesAt(index);
                if (
                    !chart.w.globals.axisCharts ||
                    chart.w.config.series.length < 2 ||
                    typeof visible !== 'boolean'
                )
                    throw new Error(
                        'Series visibility is supported for charts with multiple axis series.'
                    );
                change('setSeriesVisible', [index, visible], () =>
                    visible
                        ? chart.showSeries(series.name)
                        : chart.hideSeries(series.name)
                );
            },
            selectDataPoint: (index, point) => {
                const series = seriesAt(index);
                const axis = chart.w.globals.axisCharts;
                if (
                    !['bar', 'pie', 'donut'].includes(
                        chart.w.config.chart.type
                    ) ||
                    (axis &&
                        (!Number.isInteger(point) ||
                            point < 0 ||
                            point >= series.data.length ||
                            chart.w.globals.collapsedSeriesIndices.includes(
                                index
                            )))
                )
                    throw new Error(
                        'Choose a visible bar or pie/donut segment from the snapshot.'
                    );
                change('selectDataPoint', [index, point], () => {
                    if (
                        !chart.toggleDataPointSelection(
                            index,
                            axis ? point : undefined
                        )
                    )
                        throw new Error('The chart point is not rendered.');
                });
            },
            bind: (element) => {
                root = element;
                observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    attributes: true,
                    attributeFilter: ['class', 'data:realIndex'],
                });
                return () => observer.disconnect();
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: { actions: ['setSeriesVisible', 'selectDataPoint'] },
});
createParts(flowbiteChart, {
    root: {
        tag: 'flowbite-chart',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['connect', 'sync', 'setSeriesVisible', 'selectDataPoint'],
    },
});
