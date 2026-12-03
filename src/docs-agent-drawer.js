import '@ui-sdk/web/drawer';
import '@ui-sdk/web/collapsible';
import '@ui-sdk/web/button';
import '@ui-sdk/web/input';
import '@ui-sdk/web/textarea';
import '../assets/agentic/datepicker/adapter';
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

export function createDrawerSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const drawer = wrapper.querySelector('ui-drawer');
    // Drawer content can be portaled outside its root.
    const content = document.querySelector('ui-drawer-content');
    const agent = createAgent();
    // UI SDK names the drawer from its title part, including an as-child heading.
    const label = content
        .querySelector('ui-drawer-title')
        .textContent.trim()
        .replace(/\s+/g, ' ');
    const trigger = drawer.querySelector('ui-drawer-trigger button');
    const close = content.querySelector('ui-drawer-close button');
    const handle = content.querySelector('ui-drawer-handle button');
    const collapsible = content.querySelector('ui-collapsible');
    const picker = content.querySelector('flowbite-datepicker');
    const fields = Array.from(
        content.querySelectorAll('ui-input, ui-textarea')
    );

    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const saved = {
            open: drawer.api.isOpen(),
            snap: drawer.api.getSnapPoint(),
            collapse: collapsible?.api.isOpen(),
            fields: fields.map((field) => [field, field.api.getValue()]),
            date: picker?.api.getValue(),
            calendarMonth: picker?.api.getMonth(),
            calendarOpen: picker?.api.isOpen(),
            scroll: content.scrollTop,
            pageScroll: [
                document.defaultView.scrollX,
                document.defaultView.scrollY,
            ],
        };
        let returnFocus = document.activeElement;
        const ownedFocus = new Set([content, trigger, close, handle]);
        let restored = false;
        const restore = () => {
            if (restored) return;
            restored = true;
            selection.clear();
            if (
                document.activeElement !== document.body &&
                !ownedFocus.has(document.activeElement)
            )
                returnFocus = document.activeElement;
            saved.fields.forEach(([field, value]) => field.api.setValue(value));
            if (picker) {
                picker.api.setValue(saved.date);
                picker.api.setOpen(saved.calendarOpen);
                // Hiding the calendar resets its view to the selected date.
                picker.api.setMonth(saved.calendarMonth);
            }
            collapsible?.api.setOpen(saved.collapse);
            drawer.api.setOpen(saved.open);
            if (saved.snap !== null) drawer.api.setSnapPoint(saved.snap);
            content.scrollTop = saved.scroll;
            document.defaultView.scrollTo(...saved.pageScroll);
            const restoreFocus = () => {
                if (
                    document.activeElement !== document.body &&
                    !ownedFocus.has(document.activeElement)
                )
                    return;
                if (returnFocus?.isConnected && returnFocus !== document.body)
                    returnFocus.focus({ preventScroll: true });
                else if (ownedFocus.has(document.activeElement))
                    document.activeElement.blur();
            };
            restoreFocus();
            queueMicrotask(() => queueMicrotask(restoreFocus));
        };
        const read = async (component, name) => {
            const entries = await agent.snapshot();
            if (signal.aborted) return;
            const entry = entries.find(
                (item) => item.component === component && item.label === name
            );
            if (!entry)
                throw new Error(`The ${component} "${name}" is unavailable.`);
            return entry;
        };
        const act = async (component, name, action, args = []) => {
            if (signal.aborted) return false;
            const entry = await read(component, name);
            if (signal.aborted || entry.disabled || entry.pending) return false;
            if (!entry.actions.includes(action))
                throw new Error(`The ${action} action is unavailable.`);
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The drawer action failed.'
                );
            return result.ok;
        };
        const highlight = async (element) => {
            if (signal.aborted || !element) return;
            // Scroll only the sheet; scrolling the whole page would jump the
            // documentation when a navigation item is below its visible area.
            const rect = element.getBoundingClientRect();
            const bounds = content.getBoundingClientRect();
            if (content.contains(element) && element !== content) {
                if (rect.bottom > bounds.bottom - 16)
                    content.scrollTop += rect.bottom - bounds.bottom + 16;
                if (rect.top < bounds.top + 16)
                    content.scrollTop -= bounds.top + 16 - rect.top;
            }
            selection.select(element, { cursorPlacement: 'top-left' });
            await pause(700, signal);
        };
        const press = async (button) => {
            if (!button || signal.aborted) return;
            await highlight(button);
            await act('button', button.getAttribute('aria-label'), 'press');
            await pause(500, signal);
        };
        const focus = (field) => {
            if (signal.aborted) return;
            if (
                !ownedFocus.has(document.activeElement) &&
                document.activeElement !== document.body
            )
                returnFocus = document.activeElement;
            ownedFocus.add(field);
            field.focus({ preventScroll: true });
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            // Show a full close/open cycle even when the example starts open.
            if (drawer.api.isOpen()) {
                await read('drawer', label);
                await highlight(content);
                if (handle) {
                    await highlight(handle);
                    await act('drawer', label, 'setSnapPoint', ['60px']);
                } else {
                    await highlight(close);
                    await act('drawer', label, 'setOpen', [false]);
                }
                selection.clear();
                await pause(650, signal);
            }
            await highlight(handle || trigger);
            if (handle && drawer.api.isOpen()) {
                await act('drawer', label, 'setSnapPoint', ['content']);
            } else {
                await act('drawer', label, 'setOpen', [true]);
                if (handle)
                    await act('drawer', label, 'setSnapPoint', ['content']);
            }
            selection.clear();
            await pause(650, signal);
            if (signal.aborted) return;
            await highlight(content);

            if (collapsible) {
                await highlight(collapsible.querySelector('button'));
                await act('collapsible', 'E-commerce', 'setOpen', [true]);
                await pause(350, signal);
                await press(content.querySelector('ui-collapsible-panel a'));
            } else if (fields.length) {
                const values = picker
                    ? [
                          'Product launch',
                          'Review the new Flowbite components.',
                          'teammate@example.com',
                      ]
                    : [
                          'alex@example.com',
                          'Flowbite project',
                          'I would like to learn more about Flowbite.',
                      ];
                for (const [index, field] of fields.entries()) {
                    if (signal.aborted) break;
                    const input = field.querySelector('input, textarea');
                    await highlight(input);
                    focus(input);
                    await act(
                        field.localName === 'ui-textarea'
                            ? 'textarea'
                            : 'input',
                        input.getAttribute('aria-label'),
                        'setValue',
                        [values[index]]
                    );
                    await pause(450, signal);
                }
                if (picker && !signal.aborted) {
                    const input = picker.querySelector('input');
                    await highlight(input);
                    await act('flowbite-datepicker', 'Event date', 'setOpen', [
                        true,
                    ]);
                    await pause(350, signal);
                    const calendar = input.datepicker;
                    const day = new Date();
                    day.setDate(day.getDate() + 7);
                    const value = `${day.getFullYear()}-${String(
                        day.getMonth() + 1
                    ).padStart(2, '0')}-${String(day.getDate()).padStart(
                        2,
                        '0'
                    )}`;
                    await act('flowbite-datepicker', 'Event date', 'setMonth', [
                        value.slice(0, 7),
                    ]);
                    await highlight(
                        calendar?.pickerElement.querySelector(
                            `[data-date="${+new Date(
                                day.getFullYear(),
                                day.getMonth(),
                                day.getDate()
                            )}"]`
                        ) || input
                    );
                    await act('flowbite-datepicker', 'Event date', 'setValue', [
                        value,
                    ]);
                    await pause(600, signal);
                    await act('flowbite-datepicker', 'Event date', 'setOpen', [
                        false,
                    ]);
                }
                // Preview the filled form without submitting a message or event.
                await highlight(content.querySelector('button[type="submit"]'));
            } else if (handle) {
                await press(content.querySelector('.grid button'));
            } else {
                await press(content.querySelector('ui-button button'));
            }
            if (signal.aborted) return;
            await highlight(handle || close);
            await act('drawer', label, handle ? 'setSnapPoint' : 'setOpen', [
                handle ? '60px' : false,
            ]);
            selection.clear();
            await pause(650, signal);
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
