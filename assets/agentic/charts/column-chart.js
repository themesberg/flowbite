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
        colors: [brandColor, brandSecondaryColor],
        series: [
            {
                name: 'Organic',
                color: brandColor,
                data: [
                    {
                        x: 'Mon',
                        y: 231,
                    },
                    {
                        x: 'Tue',
                        y: 122,
                    },
                    {
                        x: 'Wed',
                        y: 63,
                    },
                    {
                        x: 'Thu',
                        y: 421,
                    },
                    {
                        x: 'Fri',
                        y: 122,
                    },
                    {
                        x: 'Sat',
                        y: 323,
                    },
                    {
                        x: 'Sun',
                        y: 111,
                    },
                ],
            },
            {
                name: 'Social media',
                color: brandSecondaryColor,
                data: [
                    {
                        x: 'Mon',
                        y: 232,
                    },
                    {
                        x: 'Tue',
                        y: 113,
                    },
                    {
                        x: 'Wed',
                        y: 341,
                    },
                    {
                        x: 'Thu',
                        y: 224,
                    },
                    {
                        x: 'Fri',
                        y: 522,
                    },
                    {
                        x: 'Sat',
                        y: 411,
                    },
                    {
                        x: 'Sun',
                        y: 243,
                    },
                ],
            },
        ],
        chart: {
            type: 'bar',
            height: '320px',
            fontFamily: 'Inter, sans-serif',
            toolbar: {
                show: false,
            },
        },
        plotOptions: {
            bar: {
                horizontal: false,
                columnWidth: '70%',
                borderRadiusApplication: 'end',
                borderRadius: 8,
            },
        },
        tooltip: {
            shared: true,
            intersect: false,
            style: {
                fontFamily: 'Inter, sans-serif',
            },
        },
        states: {
            hover: {
                filter: {
                    type: 'darken',
                    value: 1,
                },
            },
        },
        stroke: {
            show: true,
            width: 0,
            colors: ['transparent'],
        },
        grid: {
            show: false,
            strokeDashArray: 4,
            padding: {
                left: 2,
                right: 2,
                top: -14,
            },
        },
        dataLabels: {
            enabled: false,
        },
        legend: {
            show: false,
        },
        xaxis: {
            floating: false,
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
        fill: {
            opacity: 1,
        },
    };
    if (
        document.getElementById('column-chart') &&
        typeof ApexCharts !== 'undefined'
    ) {
        const chart = capture(
            new ApexCharts(
                document.getElementById('column-chart'),
                chartOptions(options)
            )
        );
        pending.push(chart.render());
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The charts example could not initialize.');
    return instance;
}
