import '../assets/agentic/spinner/spinner';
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

export function createSpinnerSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const clear = () => selection.clear();
        signal.addEventListener('abort', clear, { once: true });
        try {
            const hosts = [...wrapper.querySelectorAll('flowbite-spinner')];
            const choices =
                hosts.length > 4
                    ? [
                          hosts[0],
                          hosts[Math.floor(hosts.length / 2)],
                          hosts.at(-1),
                      ]
                    : hosts;
            for (const host of choices) {
                if (signal.aborted) break;
                const root = host.firstElementChild;
                const read = async () => {
                    const entries = await agent.query({
                        kind: 'flowbite-spinner',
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
                // Select the stable status container, not the rotating SVG.
                selection.select(root, { cursorPlacement: 'bottom-right' });
                await pause(900, signal);
                if (signal.aborted) break;
                await read();
                await pause(500, signal);
            }
        } finally {
            signal.removeEventListener('abort', clear);
            selection.destroy();
        }
    };
}
