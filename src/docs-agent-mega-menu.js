import '../assets/agentic/mega-menu/mega-menu';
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

export function createMegaMenuSimulation(wrapper) {
    const root = wrapper.querySelector('flowbite-mega-menu');
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const saved = [root.api.isOpen(), root.api.isNavigationOpen()];
        const active = document.activeElement;
        const toggle = root.querySelector('[data-mega-menu-navigation-toggle]');
        const trigger = root.querySelector('[data-mega-menu-toggle]');
        const panel = root.querySelector('[data-mega-menu-panel]');
        const restore = () => {
            selection.clear();
            root.api.restore(...saved);
            if (active?.isConnected && active !== document.body)
                active.focus({ preventScroll: true });
            else document.activeElement?.blur();
        };
        const act = async (action, args) => {
            if (signal.aborted) return;
            const [entry] = await agent.query({ kind: 'flowbite-mega-menu' });
            if (signal.aborted) return;
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The mega menu action failed.'
                );
        };
        const highlight = async (element) => {
            if (signal.aborted || !element) return;
            selection.select(element, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            if (
                toggle.getClientRects().length &&
                !root.api.isNavigationOpen()
            ) {
                await highlight(toggle);
                await act('setNavigationOpen', [true]);
                await pause(300, signal);
            }
            await highlight(trigger);
            await act('setOpen', [true]);
            await pause(400, signal);
            if (signal.aborted) return;
            await agent.snapshot();
            await highlight(panel);
            const items = root.api
                .getItems()
                .filter(
                    (item) =>
                        item.visible &&
                        !item.disabled &&
                        item.section === 'menu'
                );
            // Show a destination, or the promotional CTA in those variants.
            const item =
                items.find((item) =>
                    ['explore-our-brands', 'get-started'].includes(item.value)
                ) ||
                items[1] ||
                items[0];
            const link = [
                ...panel.querySelectorAll('[data-mega-menu-item]'),
            ].find((el) => el.dataset.megaMenuItem === item?.value);
            if (link) {
                await highlight(link);
                await act('activate', [item.value]);
                await pause(500, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            // Also restore after an abort raised inside an SDK change event,
            // whose state commit can finish after the abort listener runs.
            restore();
            selection.destroy();
        }
    };
}
