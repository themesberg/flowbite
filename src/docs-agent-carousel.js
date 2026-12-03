import '@ui-sdk/web/carousel';
import { createAgent } from '@ui-sdk/web/agent';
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

function settle(carousel, signal) {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const finish = () => {
            clearTimeout(timer);
            carousel.removeEventListener('pagechangecomplete', finish);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        // Reduced motion and an unchanged page may complete synchronously.
        const timer = setTimeout(finish, 1200);
        carousel.addEventListener('pagechangecomplete', finish, { once: true });
        signal.addEventListener('abort', finish, { once: true });
    });
}

export function createCarouselSimulation(wrapper) {
    const agent = createAgent();
    const carousel = wrapper.querySelector('ui-carousel');
    return async (signal) => {
        if (signal.aborted) return;
        // The SDK measures the viewport after binding its parts.
        for (let attempt = 0; !carousel.api.getPageCount(); attempt++) {
            if (attempt === 30) throw new Error('The carousel is not ready.');
            await pause(50, signal);
            if (signal.aborted) return;
        }
        const selection = createHighlighter();
        const page = carousel.api.getPage();
        const playing = carousel.api.isPlaying();
        const label = carousel.getAttribute('aria-label');
        const restore = () => {
            selection.clear();
            carousel.api.setPage(page);
            carousel.api.setPlaying(playing);
        };
        const read = async () => {
            const snapshot = await agent.snapshot();
            if (signal.aborted) return;
            const entry = snapshot.find(
                (item) => item.component === 'carousel' && item.label === label
            );
            if (!entry) throw new Error('The carousel is unavailable.');
            return entry;
        };
        const act = async (action, args = []) => {
            if (signal.aborted) return;
            const entry = await read();
            if (signal.aborted) return;
            if (!entry.actions.includes(action)) {
                throw new Error(`The carousel cannot perform ${action}.`);
            }
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted) {
                throw new Error(
                    result.error?.message || 'Unable to navigate the carousel.'
                );
            }
        };
        const select = (target, large = false) => {
            if (!signal.aborted && target) {
                selection.select(target, {
                    cursorPlacement: large ? 'top-left' : 'bottom-right',
                });
            }
        };
        const navigate = async (part, action, args) => {
            if (signal.aborted) return;
            const control = carousel.querySelector(part);
            select(control?.querySelector('span') || control);
            await pause(650, signal);
            if (signal.aborted) return;
            const movement = settle(carousel, signal);
            await act(action, args);
            await movement;
            if (signal.aborted) return;
            select(carousel.querySelector('ui-carousel-viewport'), true);
            await pause(450, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            // Pause through the same agent bridge used for navigation so a
            // timer cannot advance the slide during the demonstration.
            await act('pause');
            if (signal.aborted) return;
            select(carousel.querySelector('ui-carousel-viewport'), true);
            await pause(650, signal);
            await navigate('ui-carousel-next button', 'next');
            await navigate('ui-carousel-previous button', 'previous');
            const indicator = Array.from(
                carousel.querySelectorAll('ui-carousel-indicator')
            ).find((item) => Number(item.getAttribute('page')) !== page);
            if (indicator) {
                await navigate(
                    `ui-carousel-indicator[page="${indicator.getAttribute(
                        'page'
                    )}"] button`,
                    'setPage',
                    [Number(indicator.getAttribute('page'))]
                );
            }
            const toggle = carousel.querySelector(
                'ui-carousel-play-toggle button'
            );
            if (toggle && !signal.aborted) {
                select(toggle);
                await pause(650, signal);
                await act('play');
                await pause(650, signal);
                await act('pause');
            }
        } finally {
            signal.removeEventListener('abort', restore);
            // An action can commit after abort. Restore again after it settles.
            const movement = settle(carousel, signal);
            restore();
            await movement;
            selection.destroy();
        }
    };
}
