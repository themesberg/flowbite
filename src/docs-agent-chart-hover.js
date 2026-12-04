// Drive ApexCharts' own mouse handlers, including shared tooltips, formatters,
// crosshairs, and donut labels. No tooltip markup or chart options are replaced.
export function createChartHover(chart, highlighter) {
    const { config, globals } = chart.w;
    const root = globals.dom.baseEl;
    let current = null;
    const series = [...root.querySelectorAll('.apexcharts-series')].filter(
        (element) => {
            const index = Number(element.getAttribute('data:realIndex'));
            return (
                !globals.collapsedSeriesIndices.includes(index) &&
                (!config.tooltip.enabledOnSeries ||
                    config.tooltip.enabledOnSeries.includes(index)) &&
                element.getBoundingClientRect().width > 0
            );
        }
    );
    const screenPoint = (element, point) =>
        new DOMPoint(point.x, point.y).matrixTransform(element.getScreenCTM());
    const center = (element) => {
        const bounds = element.getBoundingClientRect();
        return {
            x: bounds.left + bounds.width / 2,
            y: bounds.top + bounds.height / 2,
        };
    };
    const filledPoint = (path) => {
        const bounds = path.getBBox();
        // A donut's bounding-box center can be in its hole. Choose a point
        // inside the actual slice rather than hovering empty chart space.
        const fractions = [0.5, 0.3, 0.7, 0.1, 0.9, 0.2, 0.8, 0.4, 0.6];
        for (const x of fractions) {
            for (const y of fractions) {
                const point = new DOMPoint(
                    bounds.x + bounds.width * x,
                    bounds.y + bounds.height * y
                );
                if (path.isPointInFill(point)) return screenPoint(path, point);
            }
        }
        return screenPoint(
            path,
            path.getPointAtLength(path.getTotalLength() / 4)
        );
    };
    const points = [];
    if (config.tooltip.enabled && series.length) {
        for (let step = 0; step < 3; step++) {
            const group = series[step % series.length];
            const index = Number(group.getAttribute('data:realIndex'));
            if (['line', 'area'].includes(config.chart.type)) {
                const values = (globals.seriesXvalues[index] || [])
                    .map((x, j) => ({
                        x,
                        y: globals.seriesYvalues[index]?.[j],
                    }))
                    .filter(
                        ({ x, y }) => Number.isFinite(x) && Number.isFinite(y)
                    );
                const value =
                    values[Math.floor(((values.length - 1) * (step + 1)) / 4)];
                if (value)
                    points.push({
                        target: group,
                        position: () => screenPoint(group, value),
                    });
            } else if (config.chart.type === 'bar') {
                const bars = [
                    ...group.querySelectorAll('.apexcharts-bar-area'),
                ];
                const target =
                    bars[Math.floor(((bars.length - 1) * (step + 1)) / 4)];
                if (target)
                    points.push({ target, position: () => center(target) });
            } else {
                const target = group.querySelector(
                    '.apexcharts-pie-area, .apexcharts-radialbar-area'
                );
                if (target)
                    points.push({
                        target,
                        position: () =>
                            config.chart.type === 'radialBar'
                                ? screenPoint(
                                      target,
                                      target.getPointAtLength(
                                          target.getTotalLength() / 2
                                      )
                                  )
                                : filledPoint(target),
                    });
            }
        }
    }
    const mouse = (target, type, point) =>
        target.dispatchEvent(
            new MouseEvent(type, {
                bubbles: !['mouseenter', 'mouseleave'].includes(type),
                clientX: point.x,
                clientY: point.y,
                view: window,
            })
        );
    const clear = () => {
        if (!current) return;
        const tooltip = globals.tooltip;
        // ApexCharts throttles mousemove. Cancel its pending draw so a stopped
        // preview cannot bring back a tooltip after cleanup.
        clearTimeout(tooltip.seriesHoverTimeout);
        tooltip.lastHoverTime = 0;
        const point = current.position();
        mouse(current.target, 'mouseout', point);
        mouse(current.target, 'mouseleave', point);
        clearTimeout(tooltip.seriesHoverTimeout);
        if (globals.axisCharts)
            tooltip.handleMouseOut({ tooltipEl: tooltip.getElTooltip() });
        current = null;
    };
    return {
        points,
        clear,
        show(point) {
            clear();
            current = point;
            const position = point.position();
            // Prime the container's coordinates before the slice listener reads
            // them; the following event then bubbles through the native chart.
            mouse(root, 'mousemove', position);
            mouse(point.target, 'mouseenter', position);
            mouse(point.target, 'mousemove', position);
            highlighter.select(point.target, { cursorPoint: point.position });
        },
    };
}
