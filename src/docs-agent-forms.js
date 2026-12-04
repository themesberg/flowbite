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

function demoValue(field, label) {
    if (field.type === 'password') return 'FlowbitePreview123!';
    if (field.type === 'email' || /email/i.test(label))
        return 'alex@example.com';
    if (field.type === 'tel') return '555-123-4567';
    if (field.localName === 'textarea')
        return 'I would like to learn more about Flowbite.';
    if (/first name/i.test(label)) return 'Alex';
    if (/last name/i.test(label)) return 'Morgan';
    if (/company/i.test(label)) return 'Flowbite';
    if (/username/i.test(label)) return 'alexmorgan';
    if (/name/i.test(label)) return 'Alex Morgan';
    return 'Flowbite project';
}

export function createFormSimulation(
    wrapper,
    { submitSelector = 'button[type="submit"]', sampleValue = demoValue } = {}
) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const active = document.activeElement;
        const ownedFocus = new Set();
        const roots = [...wrapper.querySelectorAll('flowbite-form')];
        const saved = [
            ...wrapper.querySelectorAll('input, textarea, select'),
        ].map((el) => ({
            el,
            value: el.value,
            checked: el.checked,
            scrollTop: el.scrollTop,
            scrollLeft: el.scrollLeft,
            start: el.selectionStart,
            end: el.selectionEnd,
        }));
        const restore = () => {
            selection.clear();
            for (const {
                el,
                value,
                checked,
                scrollTop,
                scrollLeft,
                start,
                end,
            } of saved) {
                if (el.type !== 'file') el.value = value;
                if (checked !== undefined) el.checked = checked;
                if (start !== null && start !== undefined)
                    el.setSelectionRange(start, end);
                el.scrollTop = scrollTop;
                el.scrollLeft = scrollLeft;
            }
            roots.forEach((root) => root.api.sync());
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
        };
        const highlight = async (field) => {
            if (signal.aborted) return;
            const target = field.matches('[type="checkbox"], [type="radio"]')
                ? field.closest('label') || field.parentElement
                : field;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(500, signal);
        };
        const act = async (root, action, args) => {
            if (signal.aborted) return;
            const entries = await agent.snapshot();
            if (signal.aborted) return;
            const entry = entries.find(
                (item) =>
                    item.component === 'flowbite-form' &&
                    item.label === root.getAttribute('aria-label')
            );
            if (!entry) throw new Error('The form is unavailable.');
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The form action failed.'
                );
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const root of roots) {
                const entries = await agent.snapshot();
                if (signal.aborted) break;
                const entry = entries.find(
                    (item) =>
                        item.component === 'flowbite-form' &&
                        item.label === root.getAttribute('aria-label')
                );
                if (!entry) throw new Error('The form is unavailable.');
                const radios = new Set();
                for (const item of Object.values(entry.value)) {
                    if (signal.aborted) break;
                    const field = document.getElementById(item.id);
                    if (!field || field.localName === 'button') continue;
                    if (field.type === 'radio') {
                        if (
                            field.checked ||
                            radios.has(field.name) ||
                            item.disabled
                        )
                            continue;
                        radios.add(field.name);
                    }
                    await highlight(field);
                    if (signal.aborted) break;
                    // Read disabled fields and file metadata without changing them.
                    if (
                        item.disabled ||
                        item.readOnly ||
                        field.type === 'file'
                    ) {
                        await pause(700, signal);
                        continue;
                    }
                    ownedFocus.add(field);
                    field.focus({ preventScroll: true });
                    if (field.matches('[type="checkbox"], [type="radio"]')) {
                        await act(root, 'setChecked', [
                            field.id,
                            field.type === 'radio' || !field.checked,
                        ]);
                    } else if (field.localName === 'select') {
                        const option = item.options.find(
                            (option) =>
                                !option.disabled && option.value !== field.value
                        );
                        if (option)
                            await act(root, 'setValue', [
                                field.id,
                                option.value,
                            ]);
                    } else {
                        await act(root, 'setValue', [
                            field.id,
                            sampleValue(field, item.label) ??
                                demoValue(field, item.label),
                        ]);
                    }
                    await pause(450, signal);
                }
                const submit = root.querySelector(submitSelector);
                if (submit && !signal.aborted && submit.form.checkValidity()) {
                    await highlight(submit);
                    ownedFocus.add(submit);
                    await act(root, 'press', [
                        submit.getAttribute('aria-label') ||
                            submit.textContent.trim(),
                    ]);
                }
                await pause(1000, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
