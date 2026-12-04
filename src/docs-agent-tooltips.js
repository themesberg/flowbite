import '../assets/agentic/tooltips/tooltip';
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

export function createTooltipSimulation(wrapper) {
    const agent = createAgent();
    const document = wrapper.ownerDocument;
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const focus = document.activeElement;
        const saved = [...wrapper.querySelectorAll('flowbite-tooltip')].map(
            (root) => ({ root, open: root.api.isOpen() })
        );
        const positions = [
            document.scrollingElement,
            ...wrapper.querySelectorAll('*'),
        ]
            .filter(Boolean)
            .map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop }));
        const restore = () => {
            selection.clear();
            saved.forEach(({ root, open }) => root.api.restore(open));
            if (
                focus?.isConnected &&
                focus !== document.body &&
                document.activeElement !== focus
            )
                focus.focus({ preventScroll: true });
            positions.forEach(({ el, left, top }) => {
                el.scrollLeft = left;
                el.scrollTop = top;
            });
        };
        const highlight = async (target) => {
            if (signal.aborted) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        const setOpen = async (ref, open) => {
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref, action: 'setOpen', args: [open] }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Unable to use the tooltip.'
                );
            await pause(400, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const { root } of saved) {
                if (signal.aborted) break;
                const trigger = root.firstElementChild;
                const entry = (
                    await agent.query({ kind: 'flowbite-tooltip' })
                ).find((item) => elementOf(item.ref) === trigger);
                if (signal.aborted) break;
                if (!entry || entry.disabled) continue;
                await highlight(trigger);
                await setOpen(entry.ref, true);
                if (signal.aborted) break;
                if (!root.api.isOpen()) continue;
                await agent.snapshot();
                await highlight(root.querySelector('flowbite-tooltip-content'));
                selection.clear();
                await setOpen(entry.ref, false);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
