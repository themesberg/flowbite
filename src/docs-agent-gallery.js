import '../assets/agentic/gallery/gallery';
import { setupGalleryFilters } from '../assets/agentic/gallery/filters';
import { createAgent } from '@ui-sdk/web/agent';
import { createCarouselSimulation } from './docs-agent-carousel';
import { createHighlighter } from './docs-agent-highlight';

function pause(milliseconds, signal) {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        const timer = setTimeout(finish, milliseconds);
        signal.addEventListener('abort', finish, { once: true });
    });
}

export function createGallerySimulation(wrapper) {
    setupGalleryFilters(wrapper);
    if (wrapper.querySelector('ui-carousel'))
        return createCarouselSimulation(wrapper);
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    const group = wrapper.querySelector('ui-toggle-group');
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const value = group ? [...group.value] : null;
        const active = document.activeElement;
        const restore = () => {
            selection.clear();
            if (group) group.api.setValue(value);
            if (group?.contains(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
        };
        const readImages = async (count) => {
            const images = [
                ...wrapper.querySelectorAll('flowbite-gallery-image'),
            ].filter((image) => !image.closest('[hidden]'));
            const choices =
                count === 1
                    ? images.slice(0, 1)
                    : [
                          ...new Set([
                              images[0],
                              images[Math.floor(images.length / 2)],
                              images.at(-1),
                          ]),
                      ];
            for (const image of choices) {
                if (!image || signal.aborted) break;
                const entries = await agent.snapshot();
                if (signal.aborted) break;
                const entry = entries.find(
                    (item) =>
                        item.component === 'flowbite-gallery-image' &&
                        item.label === image.getAttribute('aria-label')
                );
                if (!entry)
                    throw new Error('The gallery image is unavailable.');
                selection.select(image.querySelector('img'), {
                    cursorPlacement: 'top-left',
                });
                await pause(1000, signal);
            }
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            await readImages(group ? 1 : 3);
            if (group) {
                for (const category of ['shoes', 'gaming', 'all']) {
                    if (signal.aborted) break;
                    const button = group.querySelector(
                        `ui-toggle[value="${category}"] button`
                    );
                    selection.select(button, {
                        cursorPlacement: 'bottom-right',
                    });
                    await pause(650, signal);
                    if (signal.aborted) break;
                    const entry = (await agent.snapshot()).find(
                        (item) =>
                            item.component === 'toggle' &&
                            item.label === group.getAttribute('aria-label')
                    );
                    if (signal.aborted) break;
                    if (!entry)
                        throw new Error('The gallery filters are unavailable.');
                    const result = await agent.act(
                        {
                            steps: [
                                {
                                    ref: entry.ref,
                                    action: 'setValue',
                                    args: [[category]],
                                },
                            ],
                        },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message ||
                                'Unable to filter the gallery.'
                        );
                    await pause(400, signal);
                    await readImages(1);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
