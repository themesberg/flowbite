import '@ui-sdk/web/avatar';
import '@ui-sdk/web/tooltip';
import '@ui-sdk/web/menu';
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

export function createAvatarSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const select = (target) =>
            selection.select(target, {
                cursorPlacement: target.matches('ui-avatar, button')
                    ? 'bottom-right'
                    : 'top-left',
            });
        const popups = new Map();
        const restore = () => {
            selection.clear();
            popups.forEach((open, popup) => popup.api.setOpen(open));
            popups.clear();
        };
        // Restore before the person's pointer or keyboard action is handled.
        signal.addEventListener('abort', restore, { once: true });
        const act = async (entry, action, args) => {
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted) {
                throw new Error(
                    result.error?.message ||
                        'Unable to interact with this avatar.'
                );
            }
        };
        try {
            for (const avatar of wrapper.querySelectorAll('ui-avatar')) {
                if (signal.aborted) break;
                const snapshot = await agent.snapshot();
                const entry = snapshot.find(
                    (item) =>
                        item.component === 'avatar' &&
                        item.label === avatar.getAttribute('aria-label')
                );
                if (!entry) continue;
                select(avatar);
                await pause(900, signal);
                if (signal.aborted) break;

                const popup = avatar.closest('ui-tooltip, ui-menu');
                if (!popup) continue;
                const control = snapshot.find(
                    (item) => item.label === popup.getAttribute('aria-label')
                );
                if (!control?.actions.includes('setOpen')) continue;
                popups.set(popup, popup.api.isOpen());
                if (popups.get(popup)) {
                    await act(control, 'setOpen', [false]);
                    await pause(300, signal);
                }
                select(popup.querySelector('button'));
                await pause(300, signal);
                await act(control, 'setOpen', [true]);
                if (signal.aborted) break;
                select(
                    popup.querySelector('ui-tooltip-content, ui-menu-content')
                );
                await pause(900, signal);
                if (signal.aborted) break;

                if (popup.matches('ui-menu')) {
                    // This demo item emits an action without navigating away.
                    select(popup.querySelector('[value="settings"]'));
                    await pause(500, signal);
                    await act(control, 'press', ['Settings']);
                } else {
                    await act(control, 'setOpen', [false]);
                }
                selection.clear();
                await pause(300, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
