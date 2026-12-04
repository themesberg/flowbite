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
    const getBrandTertiaryColor = () => {
        const computedStyle = getComputedStyle(document.documentElement);
        return (
            computedStyle.getPropertyValue('--color-fg-brand-strong').trim() ||
            '#1447E6'
        );
    };
    const brandColor = getBrandColor();
    const brandSecondaryColor = getBrandSecondaryColor();
    const brandTertiaryColor = getBrandTertiaryColor();
    const getChartOptions = () => {
        return {
            series: [35.1, 23.5, 2.4, 5.4],
            colors: [brandColor, brandSecondaryColor, brandTertiaryColor],
            chart: {
                height: 320,
                width: '100%',
                type: 'donut',
            },
            stroke: {
                colors: ['transparent'],
                lineCap: '',
            },
            plotOptions: {
                pie: {
                    donut: {
                        labels: {
                            show: true,
                            name: {
                                show: true,
                                fontFamily: 'Inter, sans-serif',
                                offsetY: 20,
                            },
                            total: {
                                showAlways: true,
                                show: true,
                                label: 'Unique visitors',
                                fontFamily: 'Inter, sans-serif',
                                formatter: function (w) {
                                    const sum = w.globals.seriesTotals.reduce(
                                        (a, b) => {
                                            return a + b;
                                        },
                                        0
                                    );
                                    return '$' + sum + 'k';
                                },
                            },
                            value: {
                                show: true,
                                fontFamily: 'Inter, sans-serif',
                                offsetY: -20,
                                formatter: function (value) {
                                    return value + 'k';
                                },
                            },
                        },
                        size: '80%',
                    },
                },
            },
            grid: {
                padding: {
                    top: -2,
                },
            },
            labels: ['Direct', 'Sponsor', 'Affiliate', 'Email marketing'],
            dataLabels: {
                enabled: false,
            },
            legend: {
                position: 'bottom',
                fontFamily: 'Inter, sans-serif',
            },
            yaxis: {
                labels: {
                    formatter: function (value) {
                        return value + 'k';
                    },
                },
            },
            xaxis: {
                labels: {
                    formatter: function (value) {
                        return value + 'k';
                    },
                },
                axisTicks: {
                    show: false,
                },
                axisBorder: {
                    show: false,
                },
            },
        };
    };
    if (
        document.getElementById('donut-chart') &&
        typeof ApexCharts !== 'undefined'
    ) {
        const chart = capture(
            new ApexCharts(
                document.getElementById('donut-chart'),
                chartOptions(getChartOptions())
            )
        );
        pending.push(chart.render());

        // Get all the checkboxes by their class name
        const checkboxes = document.querySelectorAll(
            '#devices input[type="checkbox"]'
        );

        // Function to handle the checkbox change event
        function handleCheckboxChange(event, chart) {
            const checkbox = event.target;
            if (checkbox.checked) {
                switch (checkbox.value) {
                    case 'desktop':
                        chart.updateSeries([15.1, 22.5, 4.4, 8.4]);
                        break;
                    case 'tablet':
                        chart.updateSeries([25.1, 26.5, 1.4, 3.4]);
                        break;
                    case 'mobile':
                        chart.updateSeries([45.1, 27.5, 8.4, 2.4]);
                        break;
                    default:
                        chart.updateSeries([55.1, 28.5, 1.4, 5.4]);
                }
            } else {
                chart.updateSeries([35.1, 23.5, 2.4, 5.4]);
            }
        }

        // Attach the event listener to each checkbox
        checkboxes.forEach((checkbox) => {
            checkbox.addEventListener('change', (event) =>
                handleCheckboxChange(event, chart)
            );
        });
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The charts example could not initialize.');
    return instance;
}
