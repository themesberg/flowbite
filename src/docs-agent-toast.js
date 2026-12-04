import '../assets/agentic/toast/toast';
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

export function createToastSimulation(wrapper) {
    const agent = createAgent();
    const document = wrapper.ownerDocument;
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const focus = document.activeElement;
        const positions = [
            document.scrollingElement,
            ...wrapper.querySelectorAll('*'),
        ]
            .filter(Boolean)
            .map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop }));
        const dismissed = new Set();
        const minHeight = wrapper.style.minHeight;
        wrapper.style.minHeight = `${wrapper.getBoundingClientRect().height}px`;
        const restore = () => {
            selection.clear();
            dismissed.forEach((toast) => {
                if (!toast.api.isOpen()) {
                    toast.api.restore();
                    dismissed.delete(toast);
                }
            });
            wrapper.style.minHeight = minHeight;
            if (
                focus?.isConnected &&
                focus !== document.body &&
                (document.activeElement === document.body ||
                    wrapper.contains(document.activeElement))
            )
                focus.focus({ preventScroll: true });
            positions.forEach(({ el, left, top }) => {
                el.scrollLeft = left;
                el.scrollTop = top;
            });
        };
        const highlight = async (target) => {
            if (signal.aborted || !target?.getClientRects().length) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(750, signal);
        };
        const act = async (ref, action, args = []) => {
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Unable to use the toast action.'
                );
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const toast of wrapper.querySelectorAll('flowbite-toast')) {
                if (signal.aborted) break;
                const entries = await agent.query({ kind: 'flowbite-toast' });
                if (signal.aborted) break;
                const entry = entries.find(
                    (item) => elementOf(item.ref) === toast
                );
                if (!entry || !toast.api.isOpen()) continue;
                await highlight(toast);
                const progress = toast.querySelector('[data-toast-progress]');
                if (progress) await highlight(progress);
                for (const action of entry.value.actions.filter(
                    (item) => !item.dismiss && !item.disabled
                )) {
                    const control = [
                        ...toast.querySelectorAll('[data-toast-action]'),
                    ].find((el) => el.dataset.toastAction === action.value);
                    await highlight(control);
                    await act(entry.ref, 'activate', [action.value]);
                    await pause(400, signal);
                    if (signal.aborted) break;
                }
                if (signal.aborted) break;
                const dismiss = entry.value.actions.find(
                    (item) => item.dismiss && !item.disabled
                );
                if (dismiss && entry.actions.includes('dismiss')) {
                    await highlight(
                        [
                            ...toast.querySelectorAll('[data-toast-dismiss]'),
                        ].find(
                            (el) => el.dataset.toastDismiss === dismiss.value
                        )
                    );
                    if (signal.aborted) break;
                    selection.clear();
                    // Track before the action so an abort from an event handler also restores it.
                    dismissed.add(toast);
                    await act(entry.ref, 'dismiss');
                    await pause(550, signal);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
