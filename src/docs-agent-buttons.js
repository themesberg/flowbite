import '@ui-sdk/web/button';
import '@ui-sdk/web/menu';
import '@ui-sdk/web/tooltip';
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
        const ownedFocus = new Set();
        const popups = new Map(
            Array.from(
                wrapper.querySelectorAll('ui-menu, ui-tooltip'),
                (popup) => [popup, popup.api.isOpen()]
            )
        );
        let inFlight = false;
        const restore = () => {
            selection.clear();
            // Leave focus alone if the user moved it while stopping the preview.
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (
                    previousFocus?.isConnected &&
                    previousFocus !== document.body
                ) {
                    previousFocus.focus({ preventScroll: true });
                }
            }
            popups.forEach((open, popup) => popup.api.setOpen(open));
            // An interrupted SDK action may commit after the abort callback.
            // Keep the original state until it settles, then restore once more.
            if (!inFlight) {
                ownedFocus.clear();
                popups.clear();
            }
        };
        const read = async (label, component) => {
            const snapshot = await agent.snapshot();
            if (signal.aborted) return;
            const entry = snapshot.find(
                (item) => item.component === component && item.label === label
            );
            if (!entry) throw new Error(`The ${component} is unavailable.`);
            return entry;
        };
        const act = async (
            label,
            component,
            action,
            args = [],
            focusTarget
        ) => {
            if (signal.aborted) return false;
            const entry = await read(label, component);
            if (
                signal.aborted ||
                entry.disabled ||
                entry.pending ||
                !entry.actions.includes(action)
            ) {
                return false;
            }
            if (focusTarget) {
                ownedFocus.add(focusTarget);
                focusTarget.focus({ preventScroll: true });
            }
            if (signal.aborted) return false;
            inFlight = true;
            try {
                const result = await agent.act(
                    { steps: [{ ref: entry.ref, action, args }] },
                    { signal }
                );
                if (!result.ok && !signal.aborted) {
                    throw new Error(
                        result.error?.message ||
                            'Unable to interact with this control.'
                    );
                }
                return result.ok;
            } finally {
                inFlight = false;
            }
        };
        const select = (target) =>
            selection.select(target, { cursorPlacement: 'bottom-right' });
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const control of wrapper.querySelectorAll(
                'ui-button, ui-menu'
            )) {
                if (signal.aborted) break;
                const target = control.querySelector('button, a');
                if (!target?.getClientRects().length) continue;
                const menu = control.matches('ui-menu');
                const label = (menu ? control : target).getAttribute(
                    'aria-label'
                );
                await read(label, menu ? 'menu' : 'button');
                if (signal.aborted) break;
                select(target);
                await pause(650, signal);
                if (signal.aborted) break;

                if (menu) {
                    ownedFocus.add(target);
                    const items = Array.from(
                        control.querySelectorAll('ui-menu-item')
                    );
                    items.forEach((item) => ownedFocus.add(item));
                    if (control.api.isOpen()) {
                        await act(label, 'menu', 'setOpen', [false]);
                        await pause(250, signal);
                    }
                    const opened = await act(label, 'menu', 'setOpen', [true]);
                    await pause(450, signal);
                    if (signal.aborted) break;
                    const item = items.find(
                        (item) =>
                            !item.hasAttribute('disabled') &&
                            item.getClientRects().length
                    );
                    if (opened && item) {
                        select(item);
                        await pause(650, signal);
                        await act(label, 'menu', 'press', [
                            item.getAttribute('value') ||
                                item.textContent.trim(),
                        ]);
                    }
                } else {
                    const tooltip = control.closest('ui-tooltip');
                    const hint = tooltip?.getAttribute('aria-label');
                    if (tooltip) {
                        await act(hint, 'tooltip', 'setOpen', [true]);
                        await pause(550, signal);
                    }
                    // Refresh availability immediately before pressing. Disabled
                    // and pending buttons can be read but must remain inactive.
                    await act(label, 'button', 'press', [], target);
                    await pause(450, signal);
                    if (tooltip) await act(hint, 'tooltip', 'setOpen', [false]);
                }
                await pause(300, signal);
                selection.clear();
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
