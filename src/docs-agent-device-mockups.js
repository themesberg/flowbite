import '../assets/agentic/device-mockups/device-mockups';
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

export function createDeviceMockupSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const clear = () => selection.clear();
        signal.addEventListener('abort', clear, { once: true });
        try {
            for (const mockup of wrapper.querySelectorAll(
                'flowbite-device-mockup'
            )) {
                if (signal.aborted) break;
                const entry = (await agent.snapshot()).find(
                    (item) =>
                        item.component === 'flowbite-device-mockup' &&
                        item.label === mockup.getAttribute('aria-label') &&
                        !item.offPage
                );
                if (!entry || signal.aborted) continue;

                selection.select(mockup, { cursorPlacement: 'top-left' });
                await pause(1100, signal);
                if (signal.aborted) break;

                // Highlight the visible screenshot, including after a dark mode
                // change. The image and decorative hardware have no click actions.
                const screen = Array.from(mockup.querySelectorAll('img')).find(
                    (image) =>
                        image.getClientRects().length &&
                        getComputedStyle(image).visibility === 'visible'
                );
                if (screen) {
                    selection.select(screen, { cursorPlacement: 'top-left' });
                    await pause(1400, signal);
                }
                selection.clear();
            }
        } finally {
            signal.removeEventListener('abort', clear);
            selection.destroy();
        }
    };
}
