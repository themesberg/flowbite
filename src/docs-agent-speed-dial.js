import '../assets/agentic/speed-dial/speed-dial';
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

export function createSpeedDialSimulation(wrapper) {
    const agent = createAgent();
    const roots = [...wrapper.querySelectorAll('flowbite-speed-dial')];
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const document = wrapper.ownerDocument;
        const focus = document.activeElement;
        const saved = roots.map((root) => ({
            root,
            state: root.api.getState(),
        }));
        const restore = () => {
            selection.clear();
            if (focus?.isConnected && focus !== document.body)
                focus.focus({ preventScroll: true });
            else document.activeElement?.blur();
            saved.forEach(({ root, state }) => root.api.restore(state));
        };
        signal.addEventListener('abort', restore, { once: true });
        const act = async (root, action, args, target) => {
            if (signal.aborted) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(400, signal);
            if (signal.aborted) return;
            const entry = (
                await agent.query({ kind: 'flowbite-speed-dial' })
            ).find((entry) => elementOf(entry.ref) === root.firstElementChild);
            if (signal.aborted) return;
            if (!entry) throw new Error('The speed dial is unavailable.');
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Unable to use the speed dial.'
                );
            await pause(550, signal);
        };
        try {
            for (const root of roots) {
                if (signal.aborted) break;
                const trigger = root.querySelector('[data-speed-dial-toggle]');
                await act(root, 'setOpen', [true], trigger);
                if (signal.aborted) break;
                const actions = root.api
                    .getItems()
                    .filter((item) => item.available && !item.disabled);
                for (const item of actions.slice(0, 3)) {
                    const target = [
                        ...root.querySelectorAll('[data-speed-dial-action]'),
                    ].find((el) => el.dataset.speedDialAction === item.value);
                    await act(root, 'activate', [item.value], target);
                }
                await act(root, 'setOpen', [false], trigger);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
