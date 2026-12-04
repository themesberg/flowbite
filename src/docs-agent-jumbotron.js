import '../assets/agentic/jumbotron/jumbotron';
import '@ui-sdk/web/button';
import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';
import { createFormSimulation } from './docs-agent-forms';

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

export function createJumbotronSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    const simulateForms = createFormSimulation(wrapper, {
        submitSelector: 'button[type="submit"], button[type="button"]',
    });
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const active = document.activeElement;
        const ownedFocus = new Set();
        const restore = () => {
            selection.clear();
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const hero of wrapper.querySelectorAll('flowbite-jumbotron')) {
                const entries = await agent.query({
                    kind: 'flowbite-jumbotron',
                });
                if (signal.aborted) break;
                if (!entries.length)
                    throw new Error('The jumbotron is unavailable.');
                selection.select(hero.firstElementChild, {
                    cursorPlacement: 'top-left',
                });
                await pause(1000, signal);
                for (const button of hero.querySelectorAll(
                    'ui-button > button, ui-button > a'
                )) {
                    if (signal.aborted) break;
                    // The form tour handles its fields and primary action.
                    if (button.closest('form')) continue;
                    const entry = (await agent.snapshot()).find(
                        (item) =>
                            item.component === 'button' &&
                            item.label === button.getAttribute('aria-label')
                    );
                    if (signal.aborted) break;
                    if (!entry)
                        throw new Error('The jumbotron action is unavailable.');
                    if (entry.disabled || entry.pending) continue;
                    selection.select(button, {
                        cursorPlacement: 'bottom-right',
                    });
                    await pause(650, signal);
                    if (signal.aborted) break;
                    ownedFocus.add(button);
                    const result = await agent.act(
                        { steps: [{ ref: entry.ref, action: 'press' }] },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message ||
                                'The jumbotron action failed.'
                        );
                    await pause(550, signal);
                }
            }
            selection.clear();
            if (!signal.aborted && wrapper.querySelector('flowbite-form'))
                await simulateForms(signal);
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
