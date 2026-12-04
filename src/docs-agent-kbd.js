import '../assets/agentic/kbd/kbd';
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

export function createKbdSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const clear = () => selection.clear();
        signal.addEventListener('abort', clear, { once: true });
        try {
            const keys = [...wrapper.querySelectorAll('flowbite-kbd')];
            const rows = [...wrapper.querySelectorAll('tbody tr')];
            // Read each shortcut in the table, or tour representative keys in
            // long lists. The inline shortcut and arrow examples show every key.
            const choices = rows.length
                ? rows.map((row) => row.querySelector('flowbite-kbd'))
                : keys.length > 4
                ? [keys[0], keys[Math.floor(keys.length / 2)], keys.at(-1)]
                : keys;
            for (const key of choices) {
                if (signal.aborted) break;
                const label = key
                    .querySelector('flowbite-kbd-label')
                    .textContent.replace(/\s+/g, ' ')
                    .trim();
                const entries = await agent.query({ kind: 'flowbite-kbd' });
                if (signal.aborted) break;
                if (!entries.some((entry) => entry.label === label))
                    throw new Error('The keyboard label is unavailable.');
                selection.select(key.firstElementChild, {
                    cursorPlacement: 'bottom-right',
                });
                await pause(1000, signal);
            }
        } finally {
            signal.removeEventListener('abort', clear);
            selection.destroy();
        }
    };
}
