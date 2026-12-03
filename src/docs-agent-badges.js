import '@ui-sdk/web/button';
import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';
import '../assets/agentic/badge/badge';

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

export function createBadgeSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const select = (target) =>
            selection.select(target, { cursorPlacement: 'bottom-right' });
        const dismissed = new Set();
        const restore = () => {
            selection.clear();
            dismissed.forEach((badge) => badge.api.restore());
            dismissed.clear();
        };
        signal.addEventListener('abort', restore, { once: true });
        const act = async (entry, action) => {
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action }] },
                { signal }
            );
            if (!result.ok && !signal.aborted) {
                throw new Error(
                    result.error?.message ||
                        'Unable to interact with this badge.'
                );
            }
        };
        try {
            const badges = wrapper.querySelectorAll(
                'flowbite-badge, flowbite-dismissible-badge, ui-button'
            );
            for (const badge of badges) {
                if (signal.aborted) break;
                // A count inside a button is read before the button is pressed.
                if (badge.closest('ui-button') && !badge.matches('ui-button')) {
                    continue;
                }
                const target = badge.matches('ui-button')
                    ? badge.querySelector('button, a')
                    : badge;
                const snapshot = await agent.snapshot();
                const entry = snapshot.find(
                    (item) => item.label === target.getAttribute('aria-label')
                );
                if (!entry) continue;
                const count = badge.querySelector('flowbite-badge');
                if (count) {
                    const countEntry = snapshot.find(
                        (item) =>
                            item.label === count.getAttribute('aria-label')
                    );
                    if (countEntry) {
                        select(count);
                        await pause(900, signal);
                    }
                }
                if (signal.aborted) break;
                select(target);
                await pause(900, signal);
                if (signal.aborted) break;
                if (entry.actions.includes('dismiss')) {
                    select(badge.querySelector('button'));
                    await pause(400, signal);
                    if (signal.aborted) break;
                    selection.clear();
                    dismissed.add(badge);
                    await act(entry, 'dismiss');
                    if (!badge.api.isOpen()) {
                        if (signal.aborted) badge.api.restore();
                        else dismissed.add(badge);
                    } else {
                        dismissed.delete(badge);
                    }
                    await pause(500, signal);
                } else if (entry.actions.includes('press')) {
                    await act(entry, 'press');
                    await pause(500, signal);
                }
                selection.clear();
            }
            await pause(500, signal);
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
