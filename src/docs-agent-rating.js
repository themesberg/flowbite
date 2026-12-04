import '../assets/agentic/rating/rating';
import '@ui-sdk/web/button';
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

export function createRatingSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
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
        const select = (element) =>
            selection.select(element, {
                cursorPlacement:
                    element.getBoundingClientRect().height > 80
                        ? 'top-left'
                        : 'bottom-right',
            });
        const read = async (root) => {
            const entries = await agent.query({ kind: 'flowbite-rating' });
            if (
                !signal.aborted &&
                !entries.some((entry) => elementOf(entry.ref) === root)
            )
                throw new Error('The rating is unavailable.');
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const host of wrapper.querySelectorAll('flowbite-rating')) {
                if (signal.aborted) break;
                const root = host.firstElementChild;
                await read(root);
                if (signal.aborted) break;
                select(root);
                await pause(1000, signal);
                // Category scores are readings. Filter links have their own
                // button actions, so avoid selecting their rows twice.
                for (const detail of root.querySelectorAll(
                    '[data-rating-detail]'
                )) {
                    if (signal.aborted) break;
                    if (detail.querySelector('ui-button')) continue;
                    select(detail);
                    await read(root);
                    await pause(650, signal);
                }
                for (const control of root.querySelectorAll(
                    'ui-button > a, ui-button > button'
                )) {
                    if (signal.aborted) break;
                    const label = control.textContent
                        .replace(/\s+/g, ' ')
                        .trim();
                    if (['Report abuse', 'Not helpful'].includes(label))
                        continue;
                    select(control);
                    await pause(650, signal);
                    if (signal.aborted) break;
                    const entries = await agent.query({ kind: 'button' });
                    if (signal.aborted) break;
                    const entry = entries.find(
                        (item) => elementOf(item.ref) === control
                    );
                    if (!entry)
                        throw new Error('The review control is unavailable.');
                    ownedFocus.add(control);
                    const result = await agent.act(
                        { steps: [{ ref: entry.ref, action: 'press' }] },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message ||
                                'Unable to use the review control.'
                        );
                    await pause(700, signal);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
