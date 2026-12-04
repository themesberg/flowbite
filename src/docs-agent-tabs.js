import { createAgent } from '@ui-sdk/web/agent';
import { connectFlowbiteTabs } from '../assets/agentic/tabs/tabs';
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

export function createTabsSimulation(wrapper) {
    const agent = createAgent();
    const roots = [...wrapper.querySelectorAll('ui-tabs')];
    roots.forEach(connectFlowbiteTabs);
    return async (signal) => {
        if (signal.aborted) return;
        const document = wrapper.ownerDocument;
        const focus = document.activeElement;
        const selection = createHighlighter();
        const initial = roots.map((root) => ({
            root,
            value: root.api.getValue(),
        }));
        const positions = [
            document.scrollingElement,
            ...wrapper.querySelectorAll('*'),
        ]
            .filter(Boolean)
            .map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop }));
        const restore = () => {
            selection.clear();
            initial.forEach(({ root, value }) => root.api.setValue(value));
            if (focus?.isConnected && focus !== document.body)
                focus.focus({ preventScroll: true });
            else if (wrapper.contains(document.activeElement))
                document.activeElement.blur();
            positions.forEach(({ el, left, top }) => {
                el.scrollLeft = left;
                el.scrollTop = top;
            });
        };
        const highlight = async (target) => {
            if (signal.aborted || !target?.getClientRects().length) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const root of roots) {
                const start = root.api.getValue();
                const parts = [
                    ...root.querySelectorAll('ui-tabs-tab:not([disabled])'),
                ];
                const choices = parts.filter(
                    (part) => part.getAttribute('value') !== start
                );
                for (const part of choices.slice(0, 3)) {
                    if (signal.aborted) break;
                    const control = part.querySelector('button, a');
                    const target = control.getClientRects().length
                        ? control
                        : root.querySelector('[data-tab-select]');
                    await highlight(target);
                    if (signal.aborted) break;
                    const entry = (await agent.query({ kind: 'tabs' })).find(
                        (item) => item.label === root.getAttribute('aria-label')
                    );
                    if (signal.aborted) break;
                    if (!entry) throw new Error('The tabs are unavailable.');
                    const value = part.getAttribute('value');
                    const result = await agent.act(
                        {
                            steps: [
                                {
                                    ref: entry.ref,
                                    action: 'setValue',
                                    args: [value],
                                },
                            ],
                        },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message || 'Unable to select the tab.'
                        );
                    await pause(400, signal);
                    if (signal.aborted) break;
                    // The updated snapshot includes the selected panel's content.
                    await agent.snapshot();
                    const panel = [
                        ...root.querySelectorAll('ui-tabs-panel'),
                    ].find((item) => item.getAttribute('value') === value);
                    if (panel) await highlight(panel);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
