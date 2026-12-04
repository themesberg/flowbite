import '../assets/agentic/popover/popover';
import '../assets/agentic/dropdowns/adapter';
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

export function createPopoverSimulation(wrapper) {
    const agent = createAgent();
    const roots = [...wrapper.querySelectorAll('flowbite-popover')];
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const document = wrapper.ownerDocument;
        const focus = document.activeElement;
        const saved = roots.map((root) => ({ root, open: root.api.isOpen() }));
        const menus = [...wrapper.querySelectorAll('flowbite-dropdown')].map(
            (root) => ({ root, open: root.api.isOpen() })
        );
        const restore = () => {
            selection.clear();
            if (focus?.isConnected && focus !== document.body)
                focus.focus({ preventScroll: true });
            else document.activeElement?.blur();
            saved.forEach(({ root, open }) => root.api.restore(open));
            menus.forEach(({ root, open }) => root.api.setOpen(open));
        };
        signal.addEventListener('abort', restore, { once: true });
        const act = async (root, action, args, target) => {
            if (signal.aborted) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(450, signal);
            if (signal.aborted) return;
            const entry = (await agent.query({ kind: root.localName })).find(
                (entry) => entry.label === root.getAttribute('aria-label')
            );
            if (signal.aborted) return;
            if (!entry) throw new Error('The popover control is unavailable.');
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Unable to use the popover.'
                );
            await pause(650, signal);
        };
        try {
            for (const root of roots) {
                if (signal.aborted) break;
                const trigger = root.querySelector('[data-popover-toggle]');
                const panel = root.querySelector(
                    'flowbite-popover-content'
                ).firstElementChild;
                await act(root, 'setOpen', [true], trigger);
                if (signal.aborted) break;
                selection.select(panel, { cursorPlacement: 'top-left' });
                await agent.snapshot();
                await pause(800, signal);
                const actions = [
                    ...panel.querySelectorAll('[data-popover-action]'),
                ];
                const preferred = actions.filter((el) =>
                    /^(Follow|Like page|Read more|Upgrade now|@jeseleos|3,758)/.test(
                        el.textContent.trim()
                    )
                );
                for (const action of preferred.slice(0, 3)) {
                    await act(
                        root,
                        'activate',
                        [action.dataset.popoverAction],
                        action
                    );
                }
                const menu = root.querySelector('flowbite-dropdown');
                if (menu) {
                    await act(menu, 'setOpen', [true], menu.firstElementChild);
                    const item = [...menu.querySelectorAll('a')].find(
                        (el) => el.textContent.trim() === 'Add to favorites'
                    );
                    await act(menu, 'press', ['Add to favorites'], item);
                }
                await act(root, 'setOpen', [false], trigger);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            // Repeat after an abort raised inside an SDK event, once its state
            // change has committed, so stopping never leaves a panel open.
            restore();
            selection.destroy();
        }
    };
}
