import '../assets/agentic/forms/adapter';
import '../assets/agentic/datepicker/adapter';
import { connectFormControls } from '../assets/agentic/form-controls/connect';
import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';

const pause = (delay, signal) =>
    new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        const timer = setTimeout(finish, delay);
        signal.addEventListener('abort', finish, { once: true });
    });
function sampleValue(input) {
    if (input.type === 'password') return 'FlowbitePreview123!';
    if (input.localName === 'textarea')
        return 'I would like to learn more about Flowbite.';
    if (input.type === 'email') return 'alex@example.com';
    if (input.type === 'time') {
        const toMinutes = (time) => {
            const [h, m] = time.split(':').map(Number);
            return h * 60 + m;
        };
        const min = input.min ? toMinutes(input.min) : 0;
        const max = input.max ? toMinutes(input.max) : 1439;
        const step = Math.max(1, Number(input.step || 60) / 60);
        const preferred = /end/i.test(input.id) ? 660 : 600;
        const minutes = Math.min(
            max,
            Math.max(min, min + Math.round((preferred - min) / step) * step)
        );
        return `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(
            minutes % 60
        ).padStart(2, '0')}`;
    }
    if (input.pattern) {
        const pattern = new RegExp(`^(?:${input.pattern})$`);
        const candidate = [
            input.placeholder,
            '123-456-7890',
            '123-45-678',
            '10001',
            '4111111111111111',
            '1',
        ].find((value) => value && pattern.test(value));
        if (candidate) return candidate;
    }
    if (
        input.type === 'number' ||
        input.type === 'range' ||
        input.hasAttribute('data-form-input-counter')
    ) {
        const min = Number(input.min || input.dataset.formInputCounterMin || 0);
        const max = Number(
            input.max ||
                input.dataset.formInputCounterMax ||
                (input.type === 'range' ? 100 : 1000)
        );
        const step = input.step === 'any' ? 1 : Number(input.step || 1);
        const preferred = /cvv/.test(input.id)
            ? 123
            : input.type === 'range'
            ? min + (max - min) * 0.65
            : Number(input.value || min) + 2;
        return String(
            Math.min(
                max,
                Math.max(min, min + Math.round((preferred - min) / step) * step)
            )
        );
    }
    if (input.maxLength === 1) return '1';
    if (/search/i.test(input.type + input.id)) return 'Flowbite components';
    if (/phone/i.test(input.id)) return '123-456-7890';
    if (/email/i.test(input.id)) return 'alex@example.com';
    return 'Flowbite';
}

export function createFormControlsSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    const controls = connectFormControls(wrapper, {
        writeText: async () => {},
    });
    const visible = (el) =>
        !!el.getClientRects().length && !el.closest('[hidden],.hidden');
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter(),
            active = document.activeElement,
            owned = new Set();
        const roots = [...wrapper.querySelectorAll('flowbite-form')];
        const fields = [...wrapper.querySelectorAll('input,textarea,select')];
        const saved = fields.map((el) => ({
            el,
            value: el.value,
            checked: el.checked,
            selected:
                el.options && [...el.options].map((option) => option.selected),
            start: el.selectionStart,
            end: el.selectionEnd,
        }));
        const popupState = controls.popups.map((popup) => ({
            popup,
            open: popup.isOpen(),
        }));
        const calendars = [
            ...wrapper.querySelectorAll('flowbite-datepicker'),
        ].map((root) => ({
            root,
            value: root.api.getValue(),
            month: root.api.getMonth(),
            open: root.api.isOpen(),
        }));
        const scroll = [...wrapper.querySelectorAll('*')].map((el) => [
            el,
            el.scrollTop,
            el.scrollLeft,
        ]);
        const restore = () => {
            selection.clear();
            calendars.forEach(({ root, value, month, open }) => {
                root.api.setValue(value);
                root.api.setMonth(month);
                root.api.setOpen(open);
            });
            saved.forEach(({ el, value, checked, selected, start, end }) => {
                if (el.type !== 'file') el.value = value;
                if (checked !== undefined) el.checked = checked;
                if (selected)
                    [...el.options].forEach((option, i) => {
                        option.selected = selected[i];
                    });
                if (start !== null && start !== undefined)
                    el.setSelectionRange(start, end);
            });
            popupState.forEach(({ popup, open }) => popup.setOpen(open));
            controls.tooltips.forEach((tooltip) => tooltip.hide());
            controls.resetFeedback();
            roots.forEach((root) => root.api.sync());
            scroll.forEach(([el, top, left]) => {
                el.scrollTop = top;
                el.scrollLeft = left;
            });
            if (owned.has(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
        };
        const onAbort = () => queueMicrotask(restore);
        signal.addEventListener('abort', onAbort, { once: true });
        const act = async (root, action, args, component = 'flowbite-form') => {
            if (signal.aborted) return;
            const entries = await agent.query({ kind: component });
            const entry = entries.find(
                (entry) => entry.label === root.getAttribute('aria-label')
            );
            if (signal.aborted) return;
            if (!entry) throw new Error(`The ${component} is unavailable.`);
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The form action failed.'
                );
        };
        const highlight = async (el) => {
            if (!el || signal.aborted) return;
            const target = el.matches(
                'input[type="checkbox"],input[type="radio"]'
            )
                ? el.labels?.[0] || el.parentElement
                : visible(el)
                ? el
                : [
                      ...wrapper.querySelectorAll('[data-form-file-trigger]'),
                  ].find(
                      (trigger) => trigger.dataset.formFileTrigger === el.id
                  ) || el.labels?.[0];
            if (!target || !visible(target)) return;
            // Scroll inside long dropdowns and scheduling drawers, never the page.
            for (const popup of controls.popups.filter(
                (popup) => popup.isOpen() && popup.panel.contains(target)
            )) {
                for (
                    let ancestor = target.parentElement;
                    ancestor && popup.panel.contains(ancestor);
                    ancestor = ancestor.parentElement
                ) {
                    if (ancestor.scrollHeight <= ancestor.clientHeight)
                        continue;
                    const bounds = ancestor.getBoundingClientRect(),
                        box = target.getBoundingClientRect();
                    if (box.bottom > bounds.bottom - 16)
                        ancestor.scrollTop += box.bottom - bounds.bottom + 16;
                    if (box.top < bounds.top + 16)
                        ancestor.scrollTop -= bounds.top - box.top + 16;
                }
            }
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(450, signal);
        };
        const processed = new Set(),
            radioGroups = new Set();
        const edit = async (scope) => {
            for (const field of fields.filter(
                (el) => scope.contains(el) && !el.closest('flowbite-datepicker')
            )) {
                if (signal.aborted) break;
                if (
                    processed.has(field) ||
                    (!visible(field) &&
                        !field.labels?.[0]?.getClientRects().length &&
                        !field.matches('[type="file"]'))
                )
                    continue;
                if (field.type === 'radio') {
                    const key = field.name || field.id;
                    if (radioGroups.has(key) || field.checked || field.disabled)
                        continue;
                    radioGroups.add(key);
                }
                processed.add(field);
                await highlight(field);
                if (
                    signal.aborted ||
                    field.matches(':disabled') ||
                    field.readOnly
                )
                    continue;
                const root = field.closest('flowbite-form');
                if (field.type === 'file') {
                    await act(root, 'focus', [field.id]);
                    owned.add(document.activeElement);
                    await pause(700, signal);
                    continue;
                }
                owned.add(field);
                field.focus({ preventScroll: true });
                if (field.matches('[type="checkbox"],[type="radio"]'))
                    await act(root, 'setChecked', [
                        field.id,
                        field.type === 'radio' || !field.checked,
                    ]);
                else if (field.localName === 'select') {
                    const choices = [...field.options].filter(
                        (option) =>
                            !option.disabled &&
                            !option.closest('optgroup[disabled]') &&
                            option.value
                    );
                    const chosen = choices.filter((option) => !option.selected);
                    const next = field.multiple
                        ? (chosen.length ? chosen : choices)
                              .slice(0, 2)
                              .map((option) => option.value)
                        : (chosen[0] || choices[0])?.value;
                    if (next !== undefined)
                        await act(root, 'setValue', [field.id, next]);
                } else
                    await act(root, 'setValue', [field.id, sampleValue(field)]);
                await pause(400, signal);
            }
            for (const { root } of calendars.filter(
                ({ root }) =>
                    scope.contains(root) && visible(root.firstElementChild)
            )) {
                if (processed.has(root) || signal.aborted) continue;
                processed.add(root);
                const date = new Date();
                date.setDate(date.getDate() + 7);
                const value = `${date.getFullYear()}-${String(
                    date.getMonth() + 1
                ).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
                await highlight(root.firstElementChild);
                await act(root, 'setOpen', [true], 'flowbite-datepicker');
                await act(root, 'setValue', [value], 'flowbite-datepicker');
                await pause(600, signal);
                if (!root.querySelector('[inline-datepicker]'))
                    await act(root, 'setOpen', [false], 'flowbite-datepicker');
            }
        };
        try {
            for (const popup of controls.popups) {
                if (signal.aborted) break;
                await highlight(popup.trigger);
                owned.add(popup.trigger);
                owned.add(popup.panel);
                if (!popup.isOpen())
                    await act(
                        popup.trigger.closest('flowbite-form'),
                        'activate',
                        [popup.trigger.id]
                    );
                await pause(350, signal);
                await edit(popup.panel);
                const choices = [
                    ...popup.panel.querySelectorAll(
                        'a[data-form-action],button'
                    ),
                ].filter(
                    (button) =>
                        visible(button) &&
                        !button.closest('flowbite-datepicker') &&
                        !button.disabled &&
                        !/close|delete|remove|discard/i.test(
                            button.textContent
                        ) &&
                        !button.hasAttribute('data-form-collapse-toggle')
                );
                const choice =
                    choices.find((button) =>
                        button.hasAttribute('data-form-close')
                    ) ||
                    choices[1] ||
                    choices[0];
                if (choice) {
                    await highlight(choice);
                    await act(choice.closest('flowbite-form'), 'activate', [
                        choice.id,
                    ]);
                    await pause(350, signal);
                }
                if (popup.isOpen()) {
                    const close =
                        popup.panel.querySelector(
                            `[data-form-${popup.kind}-hide]`
                        ) || popup.trigger;
                    if (popup.kind === 'drawer' && close === popup.trigger)
                        popup.setOpen(false);
                    else
                        await act(close.closest('flowbite-form'), 'activate', [
                            close.id,
                        ]);
                }
            }
            await edit(wrapper);
            for (const { increment, decrement } of controls.counters) {
                for (const button of [increment, decrement])
                    if (button && !signal.aborted) {
                        await highlight(button);
                        await act(button.closest('flowbite-form'), 'activate', [
                            button.id,
                        ]);
                        await pause(400, signal);
                    }
            }
            for (const button of wrapper.querySelectorAll(
                'button[type="submit"],button[data-form-primary-action]'
            )) {
                if (
                    signal.aborted ||
                    !visible(button) ||
                    button.disabled ||
                    (button.form && !button.form.checkValidity())
                )
                    continue;
                await highlight(button);
                await act(button.closest('flowbite-form'), 'activate', [
                    button.id,
                ]);
                await pause(350, signal);
            }
            await pause(600, signal);
        } finally {
            signal.removeEventListener('abort', onAbort);
            restore();
            selection.destroy();
        }
    };
}
