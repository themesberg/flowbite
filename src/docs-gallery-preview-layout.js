// Keep filtered grids centered in the space occupied by all their images.
// Measure synchronously before paint, including after responsive width changes.
export function reserveGalleryPreviewSpace(document) {
    for (const grid of document.querySelectorAll('[data-gallery-grid]')) {
        const items = [...grid.children];
        const hidden = items.map((item) => item.hidden);
        items.forEach((item) => (item.hidden = false));
        grid.style.minHeight = '';
        const height = grid.getBoundingClientRect().height;
        grid.style.minHeight = `${height}px`;
        grid.style.alignContent = 'center';
        items.forEach((item, index) => (item.hidden = hidden[index]));
    }
}
