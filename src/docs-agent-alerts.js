import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';
import '../assets/agentic/alerts/alert';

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

export function createAlertSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const dismissed = new Set();
        const restore = () => {
            selection.clear();
            dismissed.forEach((alert) => alert.api.restore());
            dismissed.clear();
        };
        // Restore before a manual click is handled, so it keeps the final say.
        signal.addEventListener('abort', restore, { once: true });
        try {
            const alerts = wrapper.querySelectorAll(
                'flowbite-alert, flowbite-dismissible-alert'
            );
            for (const alert of alerts) {
                if (signal.aborted) break;
                const snapshot = await agent.snapshot();
                const entry = snapshot.find(
                    (item) => item.label === alert.getAttribute('aria-label')
                );
                if (!entry) continue;
                selection.select(alert);
                await pause(900, signal);
                if (signal.aborted) break;
                if (entry.actions.includes('dismiss')) {
                    selection.select(
                        alert.querySelector('button[aria-label="Close"]')
                    );
                    await pause(400, signal);
                    if (signal.aborted) break;
                    selection.clear();
                    const result = await agent.act(
                        { steps: [{ ref: entry.ref, action: 'dismiss' }] },
                        { signal }
                    );
                    if (!alert.api.isOpen()) dismissed.add(alert);
                    if (!result.ok && !signal.aborted) {
                        throw new Error(
                            result.error?.message ||
                                'Unable to dismiss this alert.'
                        );
                    }
                    await pause(600, signal);
                }
            }
            await pause(600, signal);
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
