import '../assets/agentic/datepicker/adapter';
import '@ui-sdk/web/input';
import { toISODate } from '@ui-sdk/core/date';
import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';
import { initDatepickers } from './components/datepicker';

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
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    const picker = wrapper.querySelector('flowbite-datepicker, ui-input');
    const component =
        picker.localName === 'ui-input' ? 'input' : 'flowbite-datepicker';
    const time = component === 'input';
    const calendar = time
        ? null
        : initDatepickers(wrapper)[0].getDatepickerInstance();
    const calendars = time ? [] : calendar.datepickers || [calendar];
    const popup = !time && !calendars[0].inline;
    const range = calendars.length === 2;
    const label = (time ? picker.querySelector('input') : picker).getAttribute(
        'aria-label'
    );
    // Match the vanilla documentation's initially open single-date examples.
    // This runs while the replacement iframe is still being prepared.
    if (popup && !range) calendars[0].show();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const value = picker.api.getValue();
        const calendarState = calendars.map((calendar) => ({
            calendar,
            dates: calendar.dates.slice(),
            viewDate: calendar.picker.viewDate,
            view: calendar.picker.currentView.id,
            open: calendar.active,
        }));
        const fields = Array.from(
            picker.querySelectorAll('input'),
            (input) => ({
                input,
                value: input.value,
                invalid: input.getAttribute('aria-invalid') === 'true',
            })
        );
        const originalFocus = document.activeElement;
        const focusDate = originalFocus?.getAttribute('data-date');
        const owns = (target) =>
            picker.contains(target) ||
            calendars.some((calendar) =>
                calendar.pickerElement.contains(target)
            );
        const restore = () => {
            selection.clear();
            const restoreFocus =
                document.activeElement === document.body ||
                owns(document.activeElement);
            if (time) picker.api.setValue(value);
            else {
                const restored = calendarState.map(({ dates }) =>
                    dates.length ? dates[0] : { clear: true }
                );
                if (range) calendars[0].rangepicker.setDates(...restored);
                else
                    calendars[0].setDate(calendarState[0].dates, {
                        clear: true,
                        autohide: false,
                    });
                calendarState.forEach(({ calendar, viewDate, view, open }) => {
                    if (open) calendar.show();
                    else calendar.hide();
                    calendar.picker
                        .changeFocus(viewDate)
                        .changeView(view)
                        .render();
                });
            }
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
                        document
                            .querySelector(`[data-date="${focusDate}"]`)
                            ?.focus({ preventScroll: true });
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
        const choose = async (cell, nextValue) => {
            await highlight(cell, true);
            if (signal.aborted) return;
            await act('setValue', [nextValue]);
            await pause(850, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            await highlight(
                picker.querySelector('input') || calendars[0]?.pickerElement
            );
            if (time) {
                await act('setValue', ['10:30']);
                await pause(1000, signal);
                return;
            }
            if (popup && !picker.api.isOpen()) await act('setOpen', [true]);
            const calendar = calendars[0];
            const panel = calendar.pickerElement;
            const next = panel.querySelector('.next-btn');
            if (!next.disabled) {
                await highlight(next, true);
                if (signal.aborted) return;
                await act('next');
                await highlight(panel.querySelector('.prev-btn'), true);
                if (signal.aborted) return;
                await act('previous');
            }
            const selectable = (picker) =>
                Array.from(
                    picker.pickerElement.querySelectorAll(
                        '.datepicker-cell.day:not(.disabled):not(.prev):not(.next)'
                    )
                );
            const cells = selectable(calendar);
            const first = cells[Math.min(9, cells.length - 1)];
            if (!first) return;
            const date = toISODate(new Date(Number(first.dataset.date)));
            await choose(first, range ? [date, date] : date);
            if (signal.aborted) return;
            if (range) {
                await act('setOpen', [true, 1]);
                const end =
                    selectable(calendars[1]).find(
                        (cell) =>
                            Number(cell.dataset.date) >=
                            Number(first.dataset.date) + 4 * 86400000
                    ) ||
                    selectable(calendars[1]).find(
                        (cell) =>
                            Number(cell.dataset.date) ===
                            Number(first.dataset.date)
                    );
                if (end)
                    await choose(end, [
                        date,
                        toISODate(new Date(Number(end.dataset.date))),
                    ]);
            }
            const today = panel.querySelector('.today-btn');
            if (today && today.offsetParent !== null && !signal.aborted) {
                await highlight(today, true);
                if (signal.aborted) return;
                await act('setValue', [toISODate(new Date())]);
                await pause(850, signal);
                await highlight(panel.querySelector('.clear-btn'), true);
                if (!signal.aborted) await act('clear');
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
