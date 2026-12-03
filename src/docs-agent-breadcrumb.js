import '@ui-sdk/web/button';
import '@ui-sdk/web/menu';
import '../assets/agentic/breadcrumb/breadcrumb';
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

export function createBreadcrumbSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const popups = new Map();
        let inFlight = false;
        const restore = () => {
            selection.clear();
            popups.forEach((open, popup) => popup.api.setOpen(open));
            // Restore again if an interrupted action commits after cancellation.
            if (!inFlight) popups.clear();
        };
        signal.addEventListener('abort', restore, { once: true });
        const act = async (label, component, action, args = []) => {
            if (signal.aborted) return;
            const snapshot = await agent.snapshot();
            if (signal.aborted) return;
            const entry = snapshot.find(
                (item) => item.label === label && item.component === component
            );
            if (!entry?.actions.includes(action)) {
                throw new Error(
                    `The breadcrumb action "${action}" is unavailable.`
                );
            }
            inFlight = true;
            try {
                const result = await agent.act(
                    { steps: [{ ref: entry.ref, action, args }] },
                    { signal }
                );
                if (!result.ok && !signal.aborted) {
                    throw new Error(
                        result.error?.message ||
                            'Unable to interact with this breadcrumb.'
                    );
                }
            } finally {
                inFlight = false;
            }
        };
        const selectControl = (target) =>
            selection.select(target, { cursorPlacement: 'bottom-right' });

        try {
            for (const root of wrapper.querySelectorAll(
                'flowbite-breadcrumb'
            )) {
                if (signal.aborted) break;
                const snapshot = await agent.snapshot();
                if (signal.aborted) break;
                const breadcrumb = snapshot.find(
                    (item) =>
                        item.component === 'flowbite-breadcrumb' &&
                        item.label === root.getAttribute('aria-label')
                );
                if (!breadcrumb)
                    throw new Error('The breadcrumb is unavailable.');
                for (const menu of root.querySelectorAll('ui-menu')) {
                    popups.set(menu, menu.api.isOpen());
                }
                selection.select(root);
                await pause(900, signal);

                for (const control of root.querySelectorAll(
                    'ui-button, ui-menu'
                )) {
                    if (signal.aborted) break;
                    const target = control.querySelector('button, a');
                    if (!target?.getClientRects().length) continue;
                    if (control.matches('ui-menu')) {
                        const label = control.getAttribute('aria-label');
                        if (control.api.isOpen()) {
                            await act(label, 'menu', 'setOpen', [false]);
                            await pause(300, signal);
                        }
                        if (signal.aborted) break;
                        selectControl(target);
                        await pause(500, signal);
                        await act(label, 'menu', 'setOpen', [true]);
                        await pause(500, signal);
                        if (signal.aborted) break;
                        const items = control.querySelectorAll('ui-menu-item');
                        const item = items[1] || items[0];
                        if (item?.getClientRects().length) {
                            selectControl(item);
                            await pause(650, signal);
                            await act(label, 'menu', 'press', [
                                item.textContent.trim(),
                            ]);
                        }
                    } else {
                        selectControl(target);
                        await pause(650, signal);
                        await act(
                            target.getAttribute('aria-label'),
                            'button',
                            'press'
                        );
                    }
                    await pause(450, signal);
                }
                restore();
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
