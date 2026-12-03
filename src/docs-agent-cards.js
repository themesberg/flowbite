import '@ui-sdk/web/button';
import '@ui-sdk/web/menu';
import '@ui-sdk/web/input';
import '@ui-sdk/web/password-input';
import '@ui-sdk/web/checkbox';
import '@ui-sdk/web/tabs';
import '@ui-sdk/web/accordion';
import '../assets/agentic/card/card';
import { connectCardTabs } from '../assets/agentic/card/tabs';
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

const controls =
    'ui-button, ui-menu, ui-input, ui-password-input, ui-checkbox, ui-tabs, ui-accordion';

export function createCardSimulation(wrapper) {
    const agent = createAgent();
    wrapper.querySelectorAll('ui-tabs').forEach(connectCardTabs);
    return async (signal) => {
        const selection = createHighlighter();
        const document = wrapper.ownerDocument;
        const previousFocus = document.activeElement;
        let returnFocus = previousFocus;
        const ownedFocus = new Set();
        const restoreState = [];
        let inFlight = false;
        for (const control of wrapper.querySelectorAll(controls)) {
            const api = control.api;
            if (control.matches('ui-menu')) {
                const open = api.isOpen();
                restoreState.push(() => api.setOpen(open));
            } else if (control.matches('ui-checkbox')) {
                const checked = api.getChecked();
                restoreState.push(() => api.setChecked(checked));
            } else if (!control.matches('ui-button')) {
                const value = api.getValue();
                const initial = Array.isArray(value) ? [...value] : value;
                restoreState.push(() => api.setValue(initial));
                if (control.matches('ui-password-input')) {
                    const visible = api.isVisible();
                    restoreState.push(() => api.setVisible(visible));
                }
            }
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
            restoreState.forEach((reset) => reset());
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
            // Popup mounting can schedule autofocus after its state is restored.
            queueMicrotask(() => queueMicrotask(restoreFocus));
            // An action can settle after cancellation. Restore once more then.
            if (!inFlight) {
                restoreState.length = 0;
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
                            'Unable to interact with this card.'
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
            await pause(600, signal);
        };
        const visible = (target) => Boolean(target?.getClientRects().length);
        const interact = async (root) => {
            for (const control of root.querySelectorAll(controls)) {
                if (signal.aborted) break;
                const owner = control.parentElement.closest(
                    'ui-menu, ui-tabs, ui-accordion'
                );
                if (owner && root.contains(owner)) continue;
                const kind = control.localName.slice(3);
                const target =
                    control.querySelector('button, a, input') || control;
                const label = (
                    ['button', 'input'].includes(kind) ? target : control
                ).getAttribute('aria-label');

                if (kind === 'tabs') {
                    const mobile = control.querySelector(
                        '[data-card-tab-select]'
                    );
                    for (const tab of control.querySelectorAll('ui-tabs-tab')) {
                        if (signal.aborted) break;
                        const button = tab.querySelector('button');
                        const handle = visible(button) ? button : mobile;
                        if (!visible(handle)) continue;
                        const value = tab.getAttribute('value');
                        await highlight(handle, true);
                        await act(label, kind, 'setValue', [value], handle);
                        if (signal.aborted) break;
                        const panel = Array.from(
                            control.querySelectorAll('ui-tabs-panel')
                        ).find((item) => item.getAttribute('value') === value);
                        if (visible(panel)) {
                            await highlight(panel);
                            await interact(panel);
                        }
                    }
                } else if (kind === 'accordion') {
                    for (const item of control.querySelectorAll(
                        'ui-accordion-item'
                    )) {
                        if (signal.aborted) break;
                        const trigger = item.querySelector('button');
                        if (!visible(trigger)) continue;
                        ownedFocus.add(trigger);
                        await highlight(trigger);
                        await act(label, kind, 'open', [
                            item.getAttribute('value'),
                        ]);
                        await pause(650, signal);
                    }
                } else if (visible(target)) {
                    await highlight(
                        target,
                        kind === 'checkbox' || kind === 'button'
                    );
                    if (kind === 'menu') {
                        ownedFocus.add(target);
                        ownedFocus.add(
                            control.querySelector('ui-menu-content')
                        );
                        const items = Array.from(
                            control.querySelectorAll('ui-menu-item')
                        );
                        items.forEach((item) => ownedFocus.add(item));
                        if (control.api.isOpen()) {
                            await act(label, kind, 'setOpen', [false]);
                            await pause(200, signal);
                        }
                        const opened = await act(label, kind, 'setOpen', [
                            true,
                        ]);
                        await pause(350, signal);
                        const item = items.find(
                            (item) =>
                                !item.hasAttribute('disabled') && visible(item)
                        );
                        if (opened && item && !signal.aborted) {
                            await highlight(item, true);
                            await act(label, kind, 'press', [
                                item.getAttribute('value'),
                            ]);
                        }
                    } else if (kind === 'input' || kind === 'password-input') {
                        await act(
                            label,
                            kind,
                            'setValue',
                            [
                                kind === 'input'
                                    ? 'alex@example.com'
                                    : 'Preview-only-123!',
                            ],
                            target
                        );
                    } else if (kind === 'checkbox') {
                        await act(
                            label,
                            kind,
                            'setChecked',
                            [!control.api.getChecked()],
                            control
                        );
                    } else {
                        await act(label, kind, 'press', [], target);
                    }
                }
                await pause(400, signal);
                selection.clear();
            }
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const card of wrapper.querySelectorAll('flowbite-card')) {
                if (signal.aborted) break;
                await read(card.getAttribute('aria-label'), 'flowbite-card');
                const target = card.getBoundingClientRect().height
                    ? card
                    : card.querySelector('figure, a');
                await highlight(target);
                await interact(card);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
