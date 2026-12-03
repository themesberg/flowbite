import { createChange, definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import { initDatepickers } from 'flowbite';

// Flowbite owns the calendar DOM, formatting, and keyboard behavior. This
// adapter exposes that same instance to UI SDK without rendering another UI.
export const flowbiteDatepicker = definePrimitive({
    name: 'flowbite-datepicker',
    options: { onValueChange: 'callback', onOpenChange: 'callback' },
    state: () => ({
        value: null,
        open: false,
        range: false,
        month: '',
        disabled: false,
        readOnly: false,
    }),
    api: (context) => {
        const change = createChange(context);
        let instance,
            calendars = [],
            writing = false;
        const getValue = () =>
            instance.datepickers
                ? instance.getDates('yyyy-mm-dd').map((value) => value || null)
                : instance.getDate('yyyy-mm-dd') || null;
        const getMonth = (index = 0) => {
            const date = new Date(calendars[index].picker.viewDate);
            return `${date.getFullYear()}-${String(
                date.getMonth() + 1
            ).padStart(2, '0')}`;
        };
        const sync = () =>
            context.store.set({
                value: getValue(),
                open: calendars.some((calendar) => calendar.active),
                range: calendars.length === 2,
                month: getMonth(),
                disabled: calendars.some(
                    (calendar) => calendar.inputField?.disabled
                ),
                readOnly: calendars.some(
                    (calendar) => calendar.inputField?.readOnly
                ),
            });
        const parse = (value) => {
            if (value === null) return null;
            if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
                throw new Error('Use a date in YYYY-MM-DD format.');
            const [year, month, day] = value.split('-').map(Number);
            const date = new Date(0);
            date.setHours(0, 0, 0, 0);
            date.setFullYear(year, month - 1, day);
            if (
                date.getFullYear() !== year ||
                date.getMonth() !== month - 1 ||
                date.getDate() !== day
            )
                throw new Error('The date is invalid.');
            return date;
        };
        const write = (value) => {
            writing = true;
            try {
                if (instance.datepickers) {
                    instance.setDates(
                        ...value.map((date) =>
                            date ? parse(date) : { clear: true }
                        )
                    );
                } else {
                    instance.setDate(value ? parse(value) : { clear: true });
                }
            } finally {
                writing = false;
            }
        };
        const mutable = () => {
            sync();
            const state = context.store.get();
            if (state.disabled || state.readOnly)
                throw new Error('The datepicker is not editable.');
        };
        const setValue = (value) => {
            mutable();
            const values =
                calendars.length === 2
                    ? value === null
                        ? [null, null]
                        : value
                    : [value];
            if (!Array.isArray(values) || values.length !== calendars.length)
                throw new Error('Use [start, end] for a date range.');
            values.forEach((value, index) => {
                const date = parse(value);
                if (!date) return;
                const config = calendars[index].config;
                if (
                    (config.minDate !== undefined && +date < config.minDate) ||
                    (config.maxDate !== undefined && +date > config.maxDate) ||
                    config.datesDisabled.includes(+date) ||
                    config.daysOfWeekDisabled.includes(date.getDay())
                )
                    throw new Error('The date is not selectable.');
            });
            if (
                calendars.length === 2 &&
                values[0] &&
                values[1] &&
                values[0] > values[1]
            )
                throw new Error(
                    'The end date must be on or after the start date.'
                );
            const next = calendars.length === 2 ? values : value;
            if (change('value', next, { reason: 'set-value' })) write(next);
            sync();
        };
        const calendarAt = (index) => {
            if (!Number.isInteger(index) || !calendars[index])
                throw new Error('Unknown datepicker input.');
            return calendars[index];
        };
        const setOpen = (open, index = 0) => {
            mutable();
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            const calendar = calendarAt(index);
            if (calendar.inline) return;
            const changed = change('open', open, { reason: 'set-open' });
            if (!changed && context.store.get().open !== open) return;
            writing = true;
            try {
                calendars.forEach((picker) => {
                    if (!open || picker !== calendar) picker.hide();
                });
                if (open) calendar.show();
            } finally {
                writing = false;
            }
            sync();
        };
        const setMonth = (month, index = 0) => {
            mutable();
            const calendar = calendarAt(index);
            const date = parse(`${month}-01`);
            const { minDate, maxDate } = calendar.config;
            const timestamp = Math.min(
                maxDate ?? Infinity,
                Math.max(minDate ?? -Infinity, +date)
            );
            calendar.picker.changeFocus(timestamp).changeView(0).render();
            sync();
        };
        const step = (direction, index = 0) => {
            mutable();
            const calendar = calendarAt(index);
            calendar.pickerElement
                .querySelector(direction < 0 ? '.prev-btn' : '.next-btn')
                .click();
            sync();
        };
        return {
            getValue,
            isOpen: () => calendars.some((calendar) => calendar.active),
            getMonth,
            getCalendars: () => calendars,
            setValue,
            clear: () => setValue(null),
            setOpen,
            setMonth,
            previous: (index = 0) => step(-1, index),
            next: (index = 0) => step(1, index),
            bind: (el) => {
                const [component] = initDatepickers(el);
                instance = component.getDatepickerInstance();
                calendars = instance.datepickers || [instance];
                sync();
                const update = (event) => {
                    if (writing) return;
                    if (event.type === 'changeDate') {
                        const previous = context.store.get().value;
                        if (
                            !change('value', getValue(), {
                                reason: 'select',
                                event,
                            })
                        )
                            write(previous);
                    } else if (event.type === 'show' || event.type === 'hide') {
                        change(
                            'open',
                            calendars.some((calendar) => calendar.active),
                            { reason: event.type, event }
                        );
                    }
                    sync();
                };
                const events = [
                    'changeDate',
                    'changeMonth',
                    'changeYear',
                    'show',
                    'hide',
                ];
                calendars.forEach((calendar) =>
                    events.forEach((event) =>
                        calendar.element.addEventListener(event, update)
                    )
                );
                const observer = new MutationObserver(sync);
                observer.observe(el, {
                    subtree: true,
                    attributes: true,
                    attributeFilter: ['disabled', 'readonly'],
                });
                return () => {
                    observer.disconnect();
                    calendars.forEach((calendar) =>
                        events.forEach((event) =>
                            calendar.element.removeEventListener(event, update)
                        )
                    );
                    component.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            role: 'group',
            bind: (el, part) => {
                const host = el.closest('flowbite-datepicker');
                const label = host.getAttribute('aria-label');
                if (label) el.setAttribute('aria-label', label);
                return part.api.bind(host);
            },
        }),
    }),
    agent: {
        actions: [
            'setOpen',
            'setValue',
            'clear',
            'setMonth',
            'previous',
            'next',
        ],
    },
});

createParts(flowbiteDatepicker, {
    root: {
        tag: 'flowbite-datepicker',
        // Bind to the original visible container. The display:contents host
        // has no box, so using it as the agent target would hide the component.
        target: (el) => el.firstElementChild,
        display: 'contents',
        api: [
            'getValue',
            'isOpen',
            'getMonth',
            'getCalendars',
            'setOpen',
            'setValue',
            'clear',
            'setMonth',
            'previous',
            'next',
        ],
    },
});
