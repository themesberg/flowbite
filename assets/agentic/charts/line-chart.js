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
    const getBrandSecondaryColor = () => {
        const computedStyle = getComputedStyle(document.documentElement);
        return (
            computedStyle.getPropertyValue('--color-fg-brand-subtle').trim() ||
            '#1447E6'
        );
    };
    const brandColor = getBrandColor();
    const brandSecondaryColor = getBrandSecondaryColor();
    const options = {
        chart: {
            height: '100%',
            maxWidth: '100%',
            type: 'line',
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
        dataLabels: {
            enabled: false,
        },
        stroke: {
            width: 6,
        },
        grid: {
            show: true,
            strokeDashArray: 4,
            padding: {
                left: 2,
                right: 2,
                top: -26,
            },
        },
        series: [
            {
                name: 'Clicks',
                data: [6500, 6418, 6456, 6526, 6356, 6456],
                color: brandColor,
            },
            {
                name: 'CPC',
                data: [6456, 6356, 6526, 6332, 6418, 6500],
                color: brandSecondaryColor,
            },
        ],
        legend: {
            show: false,
        },
        stroke: {
            curve: 'smooth',
        },
        xaxis: {
            categories: [
                '01 Feb',
                '02 Feb',
                '03 Feb',
                '04 Feb',
                '05 Feb',
                '06 Feb',
                '07 Feb',
            ],
            labels: {
                show: true,
                style: {
                    fontFamily: 'Inter, sans-serif',
                    cssClass: 'text-xs font-normal fill-body',
                },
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
        document.getElementById('line-chart') &&
        typeof ApexCharts !== 'undefined'
    ) {
        const chart = capture(
            new ApexCharts(
                document.getElementById('line-chart'),
                chartOptions(options)
            )
        );
        pending.push(chart.render());
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The charts example could not initialize.');
    return instance;
}
