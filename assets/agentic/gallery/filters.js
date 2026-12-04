import '@ui-sdk/web/toggle';

export function setupGalleryFilters(root = document) {
    const cleanups = [];
    for (const gallery of root.querySelectorAll('[data-gallery-filters]')) {
        const group = gallery.querySelector('ui-toggle-group');
        const items = gallery.querySelectorAll('[data-gallery-category]');
        const render = () => {
            const category = group.value?.[0] || 'all';
            for (const item of items) {
                item.hidden =
                    category !== 'all' &&
                    item.dataset.galleryCategory !== category;
            }
            for (const toggle of group.querySelectorAll('ui-toggle')) {
                const active = toggle.getAttribute('value') === category;
                const button = toggle.querySelector('button');
                for (const name of ['text-fg-brand', 'border-brand'])
                    button.classList.toggle(name, active);
                for (const name of [
                    'text-heading',
                    'border-buffer',
                    'hover:border-default',
                ])
                    button.classList.toggle(name, !active);
            }
        };
        // Read committed state so canceled changes leave the gallery untouched.
        const changed = () => queueMicrotask(render);
        group.addEventListener('valuechange', changed);
        render();
        cleanups.push(() => group.removeEventListener('valuechange', changed));
    }
    return () => cleanups.forEach((cleanup) => cleanup());
}
