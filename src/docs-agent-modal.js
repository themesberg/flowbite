import '../assets/agentic/modal/modal';
import '../assets/agentic/forms/adapter';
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

export function createModalSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const roots = [...wrapper.querySelectorAll('flowbite-modal')];
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const active = document.activeElement;
        const pageScroll = [
            document.defaultView.scrollX,
            document.defaultView.scrollY,
        ];
        const states = roots.map((root) => ({
            root,
            open: root.api.isOpen(),
            panel: root.querySelector('flowbite-modal-content')
                .firstElementChild,
        }));
        const scroll = [...wrapper.querySelectorAll('*')].map((el) => [
            el,
            el.scrollTop,
            el.scrollLeft,
        ]);
        const fields = [
            ...wrapper.querySelectorAll('input,textarea,select'),
        ].map((el) => ({ el, value: el.value, checked: el.checked }));
        const restore = () => {
            selection.clear();
            fields.forEach(({ el, value, checked }) => {
                el.value = value;
                if ('checked' in el) el.checked = checked;
            });
            wrapper
                .querySelectorAll('flowbite-form')
                .forEach((form) => form.api.sync());
            states.forEach(({ root, open }) => root.api.restore(open));
            scroll.forEach(([el, top, left]) => {
                el.scrollTop = top;
                el.scrollLeft = left;
            });
            document.defaultView.scrollTo(...pageScroll);
            if (active?.isConnected && active !== document.body)
                active.focus({ preventScroll: true });
            else document.activeElement?.blur();
        };
        const act = async (component, label, action, args) => {
            if (signal.aborted) return;
            const entries = await agent.query({ kind: component });
            const entry = entries.find((item) => item.label === label);
            if (signal.aborted) return;
            if (!entry)
                throw new Error(`The ${component} "${label}" is unavailable.`);
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The modal action failed.'
                );
        };
        const highlight = async (element, panel) => {
            if (signal.aborted || !element) return;
            if (panel?.contains(element)) {
                const bounds = panel.getBoundingClientRect(),
                    rect = element.getBoundingClientRect();
                if (rect.bottom > bounds.bottom - 16)
                    panel.scrollTop += rect.bottom - bounds.bottom + 16;
                if (rect.top < bounds.top + 16)
                    panel.scrollTop -= bounds.top + 16 - rect.top;
            }
            selection.select(element, { cursorPlacement: 'top-left' });
            await pause(650, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const { root, panel } of states) {
                if (signal.aborted) break;
                const label = root.getAttribute('aria-label');
                await highlight(root.firstElementChild);
                await act('flowbite-modal', label, 'setOpen', [true]);
                await pause(400, signal);
                if (signal.aborted) break;
                await agent.snapshot();
                await highlight(panel.firstElementChild, panel);
                const form = panel.querySelector('flowbite-form');
                if (form) {
                    const formLabel = form.getAttribute('aria-label');
                    for (const field of form.querySelectorAll(
                        'input:not([type="radio"]), textarea, select'
                    )) {
                        if (signal.aborted) break;
                        await highlight(field, panel);
                        const value =
                            field.type === 'email'
                                ? 'alex@example.com'
                                : field.type === 'password'
                                ? 'Flowbite-demo-123'
                                : field.type === 'number'
                                ? '299'
                                : field.localName === 'select'
                                ? 'PC'
                                : field.localName === 'textarea'
                                ? 'A portable monitor for the team.'
                                : 'Portable monitor';
                        await act(
                            'flowbite-form',
                            formLabel,
                            field.type === 'checkbox'
                                ? 'setChecked'
                                : 'setValue',
                            [field.id, field.type === 'checkbox' ? true : value]
                        );
                        await pause(350, signal);
                    }
                    const radio = form.querySelectorAll(
                        'input[type="radio"]'
                    )[1];
                    if (radio) {
                        await highlight(radio.labels[0], panel);
                        await act('flowbite-form', formLabel, 'setChecked', [
                            radio.id,
                            true,
                        ]);
                        await pause(550, signal);
                    }
                    const submit = form.querySelector('button[type="submit"]');
                    if (submit) await highlight(submit, panel);
                } else {
                    // Choose the non-destructive response in the confirmation
                    // example. Other buttons/links are local demonstration UI.
                    const items = root.api.getItems();
                    const choice =
                        items.find((item) => item.value === 'no-cancel') ||
                        items.find((item) => item.value === 'decline') ||
                        items.find(
                            (item) => item.value === 'coinbase-wallet'
                        ) ||
                        items.find((item) => !item.closes && !item.disabled);
                    if (choice) {
                        const button = [
                            ...panel.querySelectorAll('[data-modal-action]'),
                        ].find((el) => el.dataset.modalAction === choice.value);
                        await highlight(button, panel);
                        await act('flowbite-modal', label, 'activate', [
                            choice.value,
                        ]);
                        await pause(400, signal);
                    }
                }
                if (signal.aborted) break;
                if (root.api.isOpen()) {
                    await highlight(
                        panel.querySelector('[data-modal-close]'),
                        panel
                    );
                    await act('flowbite-modal', label, 'setOpen', [false]);
                }
                selection.clear();
                await pause(300, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
