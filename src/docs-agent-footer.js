import '../assets/agentic/footer/footer';
import '@ui-sdk/web/button';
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

export function createFooterSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const active = document.activeElement;
        const ownedFocus = new Set();
        const clear = () => {
            selection.clear();
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
        };
        signal.addEventListener('abort', clear, { once: true });
        try {
            for (const root of wrapper.querySelectorAll('flowbite-footer')) {
                if (signal.aborted) break;
                const footer = root.querySelector('footer');
                const snapshot = await agent.snapshot();
                if (signal.aborted) break;
                if (
                    !snapshot.some(
                        (item) =>
                            item.component === 'flowbite-footer' &&
                            item.label === footer.getAttribute('aria-label')
                    )
                )
                    throw new Error('The footer is unavailable.');
                selection.select(footer, { cursorPlacement: 'top-left' });
                await pause(900, signal);

                const links = [
                    ...root.querySelectorAll('ui-button > a'),
                ].filter((link) => link.getClientRects().length);
                // Show a short tour of the brand, navigation, and social links.
                const choices = new Set([
                    links[0],
                    links[Math.floor(links.length / 2)],
                    links.at(-1),
                ]);
                for (const link of choices) {
                    if (!link || signal.aborted) break;
                    selection.select(link, { cursorPlacement: 'bottom-right' });
                    await pause(650, signal);
                    if (signal.aborted) break;
                    const entries = await agent.snapshot();
                    if (signal.aborted) break;
                    const entry = entries.find(
                        (item) =>
                            item.component === 'button' &&
                            item.label === link.getAttribute('aria-label')
                    );
                    if (!entry || entry.disabled || entry.pending) continue;
                    ownedFocus.add(link);
                    const result = await agent.act(
                        {
                            steps: [{ ref: entry.ref, action: 'press' }],
                        },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message ||
                                'The footer link is unavailable.'
                        );
                    await pause(500, signal);
                }
            }
        } finally {
            signal.removeEventListener('abort', clear);
            clear();
            selection.destroy();
        }
    };
}
