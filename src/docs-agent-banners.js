import '@ui-sdk/web/button';
import '@ui-sdk/web/input';
import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';
import '../assets/agentic/banner/banner';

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

export function createBannerSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const dismissed = new Set();
        const values = new Map();
        const restore = () => {
            selection.clear();
            dismissed.forEach((banner) => banner.api.restore());
            dismissed.clear();
            values.forEach((value, input) => input.api.setValue(value));
            values.clear();
        };
        signal.addEventListener('abort', restore, { once: true });
        const act = async (target, action, args = []) => {
            if (signal.aborted) return;
            const snapshot = await agent.snapshot();
            if (signal.aborted) return;
            const entry = snapshot.find(
                (item) => item.label === target.getAttribute('aria-label')
            );
            if (!entry || !entry.actions.includes(action)) {
                throw new Error(
                    `The banner action "${action}" is unavailable.`
                );
            }
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted) {
                throw new Error(
                    result.error?.message ||
                        'Unable to interact with this banner.'
                );
            }
        };
        try {
            for (const banner of wrapper.querySelectorAll('flowbite-banner')) {
                if (signal.aborted) break;
                if (!banner.api.isOpen()) continue;
                await agent.snapshot();
                if (signal.aborted) break;
                selection.select(banner);
                await pause(900, signal);
                if (signal.aborted) break;

                const input = banner.querySelector('ui-input');
                if (input) {
                    const field = input.querySelector('input');
                    const value = input.api.getValue();
                    selection.select(field);
                    await pause(400, signal);
                    if (signal.aborted) break;
                    values.set(input, value);
                    await act(field, 'setValue', ['alex@example.com']);
                    // A listener can stop the preview inside a value change.
                    if (signal.aborted) {
                        input.api.setValue(value);
                        break;
                    }
                    await pause(600, signal);
                }

                const action = banner.querySelector(
                    'ui-button > button, ui-button > a[data-banner-action]'
                );
                if (action) {
                    if (signal.aborted) break;
                    selection.select(action);
                    await pause(600, signal);
                    await act(action, 'press');
                    await pause(600, signal);
                }
                if (signal.aborted) break;
                const close = Array.from(
                    banner.querySelectorAll('flowbite-banner-dismiss button')
                ).find((button) => button.getClientRects().length);
                if (close) {
                    selection.select(close);
                    await pause(400, signal);
                }
                if (signal.aborted) break;
                selection.clear();
                dismissed.add(banner);
                await act(banner, 'dismiss');
                if (signal.aborted && !banner.api.isOpen())
                    banner.api.restore();
                if (banner.api.isOpen()) dismissed.delete(banner);
                await pause(800, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
