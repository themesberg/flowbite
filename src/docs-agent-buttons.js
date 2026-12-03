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

export function createButtonSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const document = wrapper.ownerDocument;
        const previousFocus = document.activeElement;
        let focused;
        const restore = () => {
            selection.clear();
            // Leave focus alone if the user moved it while stopping the preview.
            if (focused && document.activeElement === focused) {
                focused.blur();
                if (
                    previousFocus?.isConnected &&
                    previousFocus !== document.body
                ) {
                    previousFocus.focus({ preventScroll: true });
                }
            }
            focused = null;
        };
        const readButton = async (target) => {
            const snapshot = await agent.snapshot();
            if (signal.aborted) return;
            const entry = snapshot.find(
                (item) =>
                    item.component === 'button' &&
                    item.label === target.getAttribute('aria-label')
            );
            if (!entry) throw new Error('The button is unavailable.');
            return entry;
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const button of wrapper.querySelectorAll('ui-button')) {
                if (signal.aborted) break;
                const target = button.querySelector('button, a');
                if (!target?.getClientRects().length) continue;
                await readButton(target);
                if (signal.aborted) break;
                selection.select(target, { cursorPlacement: 'bottom-right' });
                await pause(650, signal);
                if (signal.aborted) break;

                // Refresh availability after the pause. A loading or disabled
                // button can be read and highlighted, but must not be pressed.
                const entry = await readButton(target);
                if (signal.aborted) break;
                if (
                    !entry.disabled &&
                    !entry.pending &&
                    entry.actions.includes('press')
                ) {
                    focused = target;
                    target.focus({ preventScroll: true });
                    if (signal.aborted) break;
                    const result = await agent.act(
                        { steps: [{ ref: entry.ref, action: 'press' }] },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted) {
                        throw new Error(
                            result.error?.message ||
                                'Unable to press this button.'
                        );
                    }
                }
                await pause(450, signal);
                selection.clear();
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
