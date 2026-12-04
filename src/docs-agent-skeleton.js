import '../assets/agentic/skeleton/skeleton';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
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

export function createSkeletonSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const clear = () => selection.clear();
        signal.addEventListener('abort', clear, { once: true });
        try {
            for (const host of wrapper.querySelectorAll('flowbite-skeleton')) {
                if (signal.aborted) break;
                const root = host.firstElementChild;
                const read = async () => {
                    const entries = await agent.query({
                        kind: 'flowbite-skeleton',
                    });
                    if (signal.aborted) return;
                    if (
                        !entries.some(
                            (entry) =>
                                elementOf(entry.ref) === root &&
                                entry.value?.loading
                        )
                    )
                        throw new Error('The loading status is unavailable.');
                };
                await read();
                if (signal.aborted) break;
                selection.select(root, { cursorPlacement: 'top-left' });
                await pause(900, signal);
                // Loading is application state. Read it again without
                // changing the placeholder or restarting its animation.
                await read();
                await pause(650, signal);
            }
        } finally {
            signal.removeEventListener('abort', clear);
            selection.destroy();
        }
    };
}
