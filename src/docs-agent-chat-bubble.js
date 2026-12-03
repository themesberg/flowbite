import '@ui-sdk/web/button';
import '@ui-sdk/web/menu';
import '@ui-sdk/web/toggle';
import '@ui-sdk/web/tooltip';
import '../assets/agentic/chat-bubble/chat-bubble';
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

export function createChatBubbleSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const document = wrapper.ownerDocument;
        let returnFocus = document.activeElement;
        const ownedFocus = new Set();
        const resetState = [];
        let inFlight = false;
        for (const popup of wrapper.querySelectorAll('ui-menu, ui-tooltip')) {
            const open = popup.api.isOpen();
            resetState.push(() => popup.api.setOpen(open));
        }
        for (const toggle of wrapper.querySelectorAll('ui-toggle')) {
            const pressed = toggle.api.isPressed();
            resetState.push(() => toggle.api.setPressed(pressed));
        }
        for (const overlay of wrapper.querySelectorAll('.group > .opacity-0')) {
            const value = overlay.style.getPropertyValue('opacity');
            const priority = overlay.style.getPropertyPriority('opacity');
            resetState.push(() => {
                if (value)
                    overlay.style.setProperty('opacity', value, priority);
                else overlay.style.removeProperty('opacity');
            });
        }
        const restore = () => {
            selection.clear();
            if (
                !ownedFocus.has(document.activeElement) &&
                document.activeElement !== document.body
            ) {
                returnFocus = document.activeElement;
            }
            const destination = returnFocus;
            const focusTargets = new Set(ownedFocus);
            resetState.forEach((reset) => reset());
            const restoreFocus = () => {
                const active = document.activeElement;
                if (
                    active === destination ||
                    (!focusTargets.has(active) && active !== document.body)
                )
                    return;
                if (destination?.isConnected && destination !== document.body) {
                    destination.focus({ preventScroll: true });
                } else if (focusTargets.has(active)) {
                    active.blur();
                }
            };
            restoreFocus();
            // Restoring an open menu can schedule autofocus after this callback.
            queueMicrotask(() => queueMicrotask(restoreFocus));
            if (!inFlight) {
                resetState.length = 0;
                ownedFocus.clear();
            }
        };
        const read = async (label, component) => {
            const entries = await agent.snapshot();
            if (signal.aborted) return;
            const entry = entries.find(
                (item) => item.component === component && item.label === label
            );
            if (!entry) throw new Error(`The ${component} is unavailable.`);
            return entry;
        };
        const act = async (label, component, action, args = [], target) => {
            if (signal.aborted) return false;
            const entry = await read(label, component);
            if (
                signal.aborted ||
                entry.disabled ||
                entry.pending ||
                !entry.actions.includes(action)
            )
                return false;
            if (target) {
                ownedFocus.add(target);
                target.focus({ preventScroll: true });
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
                            'Unable to interact with this message.'
                    );
                }
                return result.ok;
            } finally {
                inFlight = false;
            }
        };
        const highlight = async (target, small = false) => {
            if (signal.aborted) return;
            selection.select(target, {
                cursorPlacement: small ? 'bottom-right' : 'top-left',
            });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const bubble of wrapper.querySelectorAll(
                'flowbite-chat-bubble'
            )) {
                if (signal.aborted) break;
                const menu = bubble.querySelector('ui-menu');
                if (menu) {
                    const trigger = menu.querySelector('button');
                    ownedFocus.add(trigger);
                    menu.querySelectorAll('ui-menu-item').forEach((item) =>
                        ownedFocus.add(item)
                    );
                    if (menu.api.isOpen()) {
                        await act(
                            menu.getAttribute('aria-label'),
                            'menu',
                            'setOpen',
                            [false]
                        );
                    }
                }
                await read(
                    bubble.getAttribute('aria-label'),
                    'flowbite-chat-bubble'
                );
                await highlight(bubble);

                for (const control of bubble.querySelectorAll(
                    'ui-button, ui-toggle'
                )) {
                    if (signal.aborted) break;
                    const target = control.querySelector('button, a');
                    if (!target?.getClientRects().length) continue;
                    // Image controls fade in using the existing hover transition.
                    const overlay = target.closest('.opacity-0');
                    if (overlay) {
                        overlay.style.setProperty('opacity', '1');
                        await pause(350, signal);
                    }
                    await highlight(target, true);
                    const label = target.getAttribute('aria-label');
                    if (control.matches('ui-toggle')) {
                        const pressed = control.api.isPressed();
                        await act(
                            label,
                            'toggle',
                            'setPressed',
                            [!pressed],
                            target
                        );
                        await pause(650, signal);
                        await act(
                            label,
                            'toggle',
                            'setPressed',
                            [pressed],
                            target
                        );
                    } else {
                        const tooltip = control.closest('ui-tooltip');
                        const hint = tooltip?.getAttribute('aria-label');
                        if (tooltip) {
                            await act(hint, 'tooltip', 'setOpen', [true]);
                            await pause(450, signal);
                        }
                        await act(label, 'button', 'press', [], target);
                        await pause(450, signal);
                        if (tooltip)
                            await act(hint, 'tooltip', 'setOpen', [false]);
                    }
                    selection.clear();
                }

                if (menu && !signal.aborted) {
                    const label = menu.getAttribute('aria-label');
                    const trigger = menu.querySelector('button');
                    await highlight(trigger, true);
                    const opened = await act(
                        label,
                        'menu',
                        'setOpen',
                        [true],
                        trigger
                    );
                    await pause(450, signal);
                    const reply = menu.querySelector(
                        'ui-menu-item[value="Reply"]'
                    );
                    if (
                        opened &&
                        !signal.aborted &&
                        reply?.getClientRects().length
                    ) {
                        await highlight(reply);
                        await act(label, 'menu', 'press', ['Reply']);
                        await pause(450, signal);
                    }
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            // A transport may finish its action after cancellation.
            restore();
            selection.destroy();
        }
    };
}
