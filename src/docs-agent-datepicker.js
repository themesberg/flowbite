import '@ui-sdk/web/date-picker';
import '@ui-sdk/web/calendar';
import '@ui-sdk/web/input';
import { toISODate } from '@ui-sdk/core/date';
import { createAgent } from '@ui-sdk/web/agent';
import { connectDatepickerExamples } from '../assets/agentic/datepicker/setup';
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

export function createDatepickerSimulation(wrapper) {
    connectDatepickerExamples(wrapper);
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    const picker = wrapper.querySelector(
        'ui-date-picker, ui-calendar, ui-input'
    );
    const component = picker.localName.slice(3);
    const time = component === 'input';
    const popup = component === 'date-picker';
    const label = (time ? picker.querySelector('input') : picker).getAttribute(
        'aria-label'
    );
    // Match the vanilla documentation's initially open single-date examples.
    // This runs while the replacement iframe is still being prepared.
    if (popup && picker.getAttribute('mode') !== 'range')
        picker.api.setOpen(true);
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const value = picker.api.getValue();
        const month = time ? null : picker.api.getMonth();
        const open = popup && picker.api.isOpen();
        const fields = Array.from(
            picker.querySelectorAll('input'),
            (input) => ({
                input,
                value: input.value,
                invalid: input.getAttribute('aria-invalid') === 'true',
            })
        );
        const originalFocus = document.activeElement;
        const focusDate = originalFocus?.getAttribute('data-value');
        const owns = (target) =>
            picker.contains(target) ||
            document.querySelector('ui-date-picker-content')?.contains(target);
        const restore = () => {
            selection.clear();
            const restoreFocus =
                document.activeElement === document.body ||
                owns(document.activeElement);
            picker.api.setValue(value);
            if (popup) picker.api.setOpen(open);
            if (!time) picker.api.setMonth(month);
            fields.forEach(({ input, value: text, invalid }) => {
                input.value = text;
                input.dispatchEvent(new Event('input', { bubbles: true }));
                if (invalid)
                    input.dispatchEvent(
                        new Event('focusout', { bubbles: true })
                    );
            });
            // Opening/closing a popup can schedule focus after this turn.
            queueMicrotask(() =>
                queueMicrotask(() => {
                    if (
                        !restoreFocus ||
                        (document.activeElement !== document.body &&
                            !owns(document.activeElement))
                    )
                        return;
                    if (
                        originalFocus?.isConnected &&
                        originalFocus !== document.body
                    ) {
                        originalFocus.focus({ preventScroll: true });
                    } else if (focusDate && !time) {
                        picker.api.focus(focusDate);
                    } else if (owns(document.activeElement)) {
                        document.activeElement.blur();
                    }
                })
            );
        };
        const act = async (action, args = []) => {
            if (signal.aborted) return false;
            const snapshot = await agent.snapshot();
            if (signal.aborted) return false;
            const entry = snapshot.find(
                (item) => item.component === component && item.label === label
            );
            if (!entry) throw new Error('The datepicker is unavailable.');
            if (entry.disabled || entry.readOnly || entry.pending) return false;
            if (!entry.actions.includes(action))
                throw new Error(`The datepicker cannot perform ${action}.`);
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'Unable to select a date.'
                );
            return result.ok;
        };
        const highlight = async (target, small = false) => {
            if (signal.aborted || !target) return;
            selection.select(target, {
                cursorPlacement: small ? 'bottom-right' : 'top-left',
            });
            await pause(650, signal);
        };
        const find = (selector) => document.querySelector(selector);
        const choose = async (date, nextValue) => {
            await highlight(
                find(`ui-calendar-day[data-value="${date}"]`),
                true
            );
            if (signal.aborted) return;
            await act('setValue', [nextValue]);
            // Imperative setValue keeps the popup open; reproduce this example's
            // user selection behavior with the separate public open action.
            if (popup && picker.getAttribute('close-on-select') !== 'false') {
                await act('setOpen', [false]);
            }
            await pause(850, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            await highlight(time ? picker.querySelector('input') : picker);
            if (time) {
                await act('setValue', ['10:30']);
                await pause(1000, signal);
                return;
            }
            if (popup && !picker.api.isOpen()) {
                await highlight(
                    picker.querySelector('ui-date-picker-trigger button'),
                    true
                );
                await act('setOpen', [true]);
                await pause(350, signal);
            }
            const before = picker.api.getMonth();
            const next = find('ui-calendar-next button');
            if (!next?.disabled) {
                await highlight(next, true);
                await act('next');
                await pause(350, signal);
                if (picker.api.getMonth() !== before) {
                    await highlight(find('ui-calendar-previous button'), true);
                    await act('previous');
                    await pause(350, signal);
                }
            }
            if (signal.aborted) return;
            const days = Array.from(
                document.querySelectorAll('ui-calendar-day[data-value]')
            ).filter(
                (day) =>
                    !day.hasAttribute('data-disabled') &&
                    !day.hasAttribute('data-unavailable') &&
                    !day.hasAttribute('data-outside') &&
                    day.getClientRects().length
            );
            if (!days.length)
                throw new Error('No selectable dates are available.');
            const start =
                days[Math.min(9, days.length - 1)].getAttribute('data-value');
            if (picker.getAttribute('mode') === 'range') {
                const end =
                    days[Math.min(13, days.length - 1)].getAttribute(
                        'data-value'
                    );
                await choose(start, [start, start]);
                await choose(end, [start, end]);
            } else {
                await choose(start, start);
            }
            const today = find('[data-today-preset]');
            if (today && !signal.aborted) {
                await highlight(today.querySelector('button'), true);
                await act('setValue', [toISODate(new Date())]);
                await pause(650, signal);
                await highlight(find('ui-date-picker-clear button'), true);
                await act('clear');
                await pause(650, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            // Repeat after a pending agent action settles following cancellation.
            restore();
            selection.destroy();
        }
    };
}
