import '@ui-sdk/web/progress';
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

export function createProgressSimulation(wrapper) {
    const agent = createAgent();
    const roots = [...wrapper.querySelectorAll('ui-progress')];
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const saved = roots.map((root) => ({
            root,
            value: root.getAttribute('value'),
        }));
        const motion = wrapper.ownerDocument.createElement('style');
        motion.textContent = `
            #exampleWrapper ui-progress-indicator {
                transition: width 450ms ease-out;
            }
            @media (prefers-reduced-motion: reduce) {
                #exampleWrapper ui-progress-indicator { transition: none; }
            }
        `;
        wrapper.ownerDocument.head.append(motion);
        const restore = () => {
            selection.clear();
            motion.remove();
            saved.forEach(({ root, value }) => {
                if (value === null) root.removeAttribute('value');
                else root.setAttribute('value', value);
            });
        };
        signal.addEventListener('abort', restore, { once: true });
        const read = async (root) => {
            if (signal.aborted) return;
            const entries = await agent.query({ kind: 'progress' });
            if (signal.aborted) return;
            if (!entries.some((entry) => elementOf(entry.ref) === root))
                throw new Error('The progress reading is unavailable.');
        };
        try {
            for (const root of roots) {
                if (signal.aborted) break;
                selection.select(root, { cursorPlacement: 'top-left' });
                await read(root);
                await pause(650, signal);
                const min = Number(root.getAttribute('aria-valuemin') ?? 0);
                const max = Number(root.getAttribute('aria-valuemax') ?? 100);
                const current = Number(
                    root.getAttribute('aria-valuenow') ?? min
                );
                // Progress is a reading, with no agent actions. Simulate task
                // updates from the application, then let the agent read them.
                for (const fraction of [0.4, 0.75, 1]) {
                    if (signal.aborted || current >= max) break;
                    root.setAttribute(
                        'value',
                        String(current + (max - current) * fraction)
                    );
                    await read(root);
                    await pause(650, signal);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
