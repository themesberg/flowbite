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
    const options = {
        series: [
            {
                name: 'Income',
                color: '#007A55',
                data: ['1420', '1620', '1820', '1420', '1650', '2120'],
            },
            {
                name: 'Expense',
                data: ['788', '810', '866', '788', '1100', '1200'],
                color: '#C70036',
            },
        ],
        chart: {
            sparkline: {
                enabled: false,
            },
            type: 'bar',
            width: '100%',
            height: 400,
            toolbar: {
                show: false,
            },
        },
        fill: {
            opacity: 1,
        },
        plotOptions: {
            bar: {
                horizontal: true,
                columnWidth: '100%',
                borderRadiusApplication: 'end',
                borderRadius: 6,
                dataLabels: {
                    position: 'top',
                },
            },
        },
        legend: {
            show: true,
            position: 'bottom',
        },
        dataLabels: {
            enabled: false,
        },
        tooltip: {
            shared: true,
            intersect: false,
            formatter: function (value) {
                return '$' + value;
            },
        },
        xaxis: {
            labels: {
                show: true,
                style: {
                    fontFamily: 'Inter, sans-serif',
                    cssClass: 'text-xs font-normal fill-body',
                },
                formatter: function (value) {
                    return '$' + value;
                },
            },
            categories: ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
            axisTicks: {
                show: false,
            },
            axisBorder: {
                show: false,
            },
        },
        yaxis: {
            labels: {
                show: true,
                style: {
                    fontFamily: 'Inter, sans-serif',
                    cssClass: 'text-xs font-normal fill-body',
                },
            },
        },
        grid: {
            show: true,
            strokeDashArray: 4,
            padding: {
                left: 2,
                right: 2,
                top: -20,
            },
        },
        fill: {
            opacity: 1,
        },
    };
    if (
        document.getElementById('bar-chart') &&
        typeof ApexCharts !== 'undefined'
    ) {
        const chart = capture(
            new ApexCharts(
                document.getElementById('bar-chart'),
                chartOptions(options)
            )
        );
        pending.push(chart.render());
    }
    await Promise.all(pending);
    if (!instance) throw new Error('The charts example could not initialize.');
    return instance;
}
