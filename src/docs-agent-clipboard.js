import '@ui-sdk/web/button';
import '@ui-sdk/web/input';
import '@ui-sdk/web/tooltip';
import '@ui-sdk/web/dialog';
import '../assets/agentic/clipboard/source';
import { connectClipboards } from '../assets/agentic/clipboard/copy';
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

export function createClipboardSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    // Include portaled dialog and tooltip content in this isolated example.
    const clipboards = connectClipboards(document, {
        writeText: (text, details) => {
            if (details.source === 'agent') return Promise.resolve();
            const clipboard = document.defaultView.navigator.clipboard;
            if (!clipboard?.writeText)
                throw new Error('Clipboard access is unavailable.');
            return clipboard.writeText(text);
        },
    });
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const savedFeedback = new Map(
            clipboards.map((item) => [item, item.snapshot()])
        );
        const dialog = document.querySelector('ui-dialog');
        const wasOpen = dialog?.api.isOpen();
        let returnFocus = document.activeElement;
        const ownedFocus = new Set(
            document.querySelectorAll(
                'ui-dialog-trigger button, ui-dialog-close button, ui-dialog-content'
            )
        );
        let inFlight = false;
        const restore = () => {
            selection.clear();
            if (
                !ownedFocus.has(document.activeElement) &&
                document.activeElement !== document.body
            ) {
                returnFocus = document.activeElement;
            }
            const destination = returnFocus;
            savedFeedback.forEach((state, item) => item.restore(state));
            dialog?.api.setOpen(wasOpen);
            const restoreFocus = () => {
                const active = document.activeElement;
                if (
                    active === destination ||
                    (!ownedFocus.has(active) && active !== document.body)
                )
                    return;
                if (destination?.isConnected && destination !== document.body) {
                    destination.focus({ preventScroll: true });
                } else if (ownedFocus.has(active)) active.blur();
            };
            restoreFocus();
            queueMicrotask(() => queueMicrotask(restoreFocus));
            // A late action must not revive copied feedback after cancellation.
            if (!inFlight) savedFeedback.clear();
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
                // A user can move focus to another control while stopping us.
                if (
                    !ownedFocus.has(document.activeElement) &&
                    document.activeElement !== document.body
                )
                    returnFocus = document.activeElement;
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
                if (!result.ok && !signal.aborted)
                    throw new Error(
                        result.error?.message || 'Unable to copy this source.'
                    );
                return result.ok;
            } finally {
                inFlight = false;
            }
        };
        const highlight = async (target, small = false) => {
            if (signal.aborted || !target) return;
            selection.select(target, {
                cursorPlacement: small ? 'bottom-right' : 'top-left',
            });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            if (dialog && !dialog.api.isOpen()) {
                const trigger = dialog.querySelector(
                    'ui-dialog-trigger button'
                );
                await highlight(trigger, true);
                await act(
                    dialog.getAttribute('aria-label'),
                    'dialog',
                    'setOpen',
                    [true],
                    trigger
                );
                await pause(450, signal);
            }
            for (const clipboard of clipboards) {
                if (signal.aborted) break;
                const control = clipboard.element;
                const target = document.getElementById(
                    control.dataset.clipboardTarget
                );
                if (!target?.getClientRects().length) continue;
                const field = target.matches('input, textarea');
                const source = field
                    ? target
                    : target.closest('flowbite-clipboard');
                await read(
                    source.getAttribute('aria-label'),
                    field ? 'input' : 'flowbite-clipboard'
                );
                await highlight(source);
                const button = control.querySelector('button');
                await highlight(button, true);
                await act(
                    button.getAttribute('aria-label'),
                    'button',
                    'press',
                    [],
                    button
                );
                await pause(1000, signal);
                if (signal.aborted) break;
                clipboard.restore(savedFeedback.get(clipboard));
                selection.clear();
            }
            if (dialog && !signal.aborted && dialog.api.isOpen()) {
                const close = document.querySelector('ui-dialog-close button');
                await highlight(close, true);
                await act(
                    dialog.getAttribute('aria-label'),
                    'dialog',
                    'setOpen',
                    [false]
                );
                await pause(650, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
