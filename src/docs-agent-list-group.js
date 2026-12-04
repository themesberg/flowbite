import '../assets/agentic/list-group/list-group';
import '@ui-sdk/web/button';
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

export function createListGroupSimulation(wrapper) {
    const agent = createAgent();
    const document = wrapper.ownerDocument;
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const active = document.activeElement;
        const ownedFocus = new Set();
        const popups = new Map(
            [...wrapper.querySelectorAll('ui-tooltip')].map((popup) => [
                popup,
                popup.api.isOpen(),
            ])
        );
        const restore = () => {
            selection.clear();
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
            popups.forEach((open, popup) => popup.api.setOpen(open));
        };
        const highlight = async (target, small = false) => {
            if (signal.aborted) return;
            selection.select(target, {
                cursorPlacement: small ? 'bottom-right' : 'top-left',
            });
            await pause(750, signal);
        };
        const act = async (component, label, action, args = []) => {
            if (signal.aborted) return;
            // query also discovers tooltips before their first hover/focus.
            const entry = (await agent.query({ kind: component })).find(
                (item) => item.component === component && item.label === label
            );
            if (signal.aborted) return;
            if (!entry)
                throw new Error('The list group control is unavailable.');
            if (entry.disabled || entry.pending) return;
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The list group action failed.'
                );
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const list of wrapper.querySelectorAll(
                'flowbite-list-group'
            )) {
                const entries = await agent.query({
                    kind: 'flowbite-list-group',
                });
                if (signal.aborted) break;
                const entry = entries.find(
                    (item) =>
                        item.label ===
                        list.firstElementChild.getAttribute('aria-label')
                );
                if (!entry) throw new Error('The list group is unavailable.');
                await highlight(list.firstElementChild);
                const rows = [
                    ...list.querySelectorAll('[data-list-group-item]'),
                ];
                const users = Boolean(list.querySelector('ui-tooltip'));
                const controls = [
                    ...list.querySelectorAll(
                        'ui-button > button, ui-button > a'
                    ),
                ];
                if (!controls.length) {
                    const choices =
                        rows.length > 4
                            ? [
                                  rows[0],
                                  rows[Math.floor(rows.length / 2)],
                                  rows.at(-1),
                              ]
                            : rows;
                    for (const row of choices) {
                        if (signal.aborted) break;
                        await highlight(row);
                    }
                } else {
                    const choices = users
                        ? [controls[0]]
                        : controls
                              .filter(
                                  (control) =>
                                      !control.hasAttribute('aria-current')
                              )
                              .slice(0, 2);
                    if (users) await highlight(rows[0]);
                    for (const control of choices) {
                        if (signal.aborted) break;
                        await highlight(control, users);
                        ownedFocus.add(control);
                        await act(
                            'button',
                            control.getAttribute('aria-label'),
                            'press'
                        );
                        await pause(500, signal);
                    }
                    const disabled = controls.find(
                        (control) => control.disabled
                    );
                    if (disabled) await highlight(disabled);
                }
                const popup = list.querySelector('ui-tooltip');
                if (popup && !signal.aborted) {
                    const trigger = popup.querySelector('button');
                    const label = trigger.getAttribute('aria-label');
                    await highlight(trigger, true);
                    await act('tooltip', label, 'setOpen', [true]);
                    if (signal.aborted) break;
                    await highlight(
                        popup.querySelector('ui-tooltip-content'),
                        true
                    );
                    await act('tooltip', label, 'setOpen', [false]);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
