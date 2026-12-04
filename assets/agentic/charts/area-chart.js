import { initFlowbite } from 'flowbite';
import ApexCharts from 'apexcharts';

// Generated from content/plugins/charts.md; retains the original plugin configuration.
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
    const chartOptions = (options) =>
        preview
            ? {
                  ...options,
                  chart: { ...options.chart, animations: { enabled: false } },
              }
            : options;
    // Get the CSS variable --color-brand and convert it to hex for ApexCharts
    const getBrandColor = () => {
        // Get the computed style of the document's root element
        const computedStyle = getComputedStyle(document.documentElement);

        // Get the value of the --color-brand CSS variable
        return (
            computedStyle.getPropertyValue('--color-fg-brand').trim() ||
            '#1447E6'
        );
    };
    const brandColor = getBrandColor();
    const options = {
        chart: {
            height: '100%',
            maxWidth: '100%',
            type: 'area',
            fontFamily: 'Inter, sans-serif',
            dropShadow: {
                enabled: false,
            },
            toolbar: {
                show: false,
            },
        },
        tooltip: {
            enabled: true,
            x: {
                show: false,
            },
        },
        fill: {
            type: 'gradient',
            gradient: {
                opacityFrom: 0.55,
                opacityTo: 0,
                shade: brandColor,
                gradientToColors: [brandColor],
            },
        },
        dataLabels: {
            enabled: false,
        },
        stroke: {
            width: 6,
        },
        grid: {
            show: false,
            strokeDashArray: 4,
            padding: {
                left: 2,
                right: 2,
                top: 0,
            },
        },
        series: [
            {
                name: 'New users',
                data: [6500, 6418, 6456, 6526, 6356, 6456],
                color: brandColor,
            },
        ],
        xaxis: {
            categories: [
                '01 February',
                '02 February',
                '03 February',
                '04 February',
                '05 February',
                '06 February',
                '07 February',
            ],
            labels: {
                show: false,
            },
            axisBorder: {
                show: false,
            },
            axisTicks: {
                show: false,
            },
        },
        yaxis: {
            show: false,
        },
    };
    if (
        document.getElementById('area-chart') &&
        typeof ApexCharts !== 'undefined'
    ) {
        const chart = capture(
            new ApexCharts(
                document.getElementById('area-chart'),
                chartOptions(options)
            )
        );
        pending.push(chart.render());
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The charts example could not initialize.');
    return instance;
}
