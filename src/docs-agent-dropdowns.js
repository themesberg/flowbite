import { initDropdownNavigation } from '../assets/agentic/dropdowns/adapter';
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

export function createDropdownSimulation(wrapper) {
    initDropdownNavigation(wrapper);
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    const roots = [...wrapper.querySelectorAll('flowbite-dropdown')];
    const calendar = wrapper.querySelector('flowbite-datepicker');
    const navigation = wrapper.querySelector(
        '[data-dropdown-navigation-toggle]'
    );
    const navigationPanel =
        navigation &&
        document.getElementById(navigation.dataset.dropdownNavigationToggle);

    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const saved = roots.map((root) => ({
            root,
            open: root.api.isOpen(),
            value: root.api.getValue(),
        }));
        const scrolling = [...wrapper.querySelectorAll('*')]
            .filter((el) => el.scrollHeight > el.clientHeight)
            .map((el) => [el, el.scrollTop, el.scrollLeft]);
        const active = document.activeElement;
        const pageScroll = [
            document.defaultView.scrollX,
            document.defaultView.scrollY,
        ];
        const navHidden = navigationPanel?.classList.contains('hidden');
        const dates = calendar && {
            value: calendar.api.getValue(),
            open: calendar.api.isOpen(),
            months: calendar.api
                .getCalendars()
                .map((_, i) => calendar.api.getMonth(i)),
            active: calendar.api
                .getCalendars()
                .findIndex((picker) => picker.active),
        };
        let restored = false;
        const restore = () => {
            if (restored) return;
            restored = true;
            selection.clear();
            saved.forEach(({ root, value }) => root.api.restoreValue(value));
            saved.forEach(({ root, open }) => root.api.setOpen(open));
            if (calendar) {
                calendar.api.setValue(dates.value);
                calendar.api.setOpen(dates.open, Math.max(dates.active, 0));
                dates.months.forEach((month, i) =>
                    calendar.api.setMonth(month, i)
                );
            }
            if (navigationPanel) {
                navigationPanel.classList.toggle('hidden', navHidden);
                navigation.setAttribute('aria-expanded', String(!navHidden));
            }
            scrolling.forEach(([el, top, left]) => {
                el.scrollTop = top;
                el.scrollLeft = left;
            });
            document.defaultView.scrollTo(...pageScroll);
            if (active?.isConnected && active !== document.body)
                active.focus({ preventScroll: true });
            else document.activeElement?.blur();
        };
        const act = async (label, component, action, args = []) => {
            if (signal.aborted) return;
            const snapshot = await agent.snapshot();
            if (signal.aborted) return;
            const entry = snapshot.find(
                (item) => item.component === component && item.label === label
            );
            if (!entry?.actions.includes(action))
                throw new Error(
                    `The dropdown action "${action}" is unavailable for ${label}.`
                );
            const result = await agent.act(
                { steps: [{ ref: entry.ref, action, args }] },
                { signal }
            );
            if (!result.ok && !signal.aborted)
                throw new Error(
                    result.error?.message || 'The dropdown action failed.'
                );
        };
        const perform = (root, action, args) =>
            act(
                root.getAttribute('aria-label'),
                'flowbite-dropdown',
                action,
                args
            );
        const highlight = async (el) => {
            if (!el || signal.aborted) return;
            // Scroll the menu's own list, without moving the documentation page.
            for (
                let parent = el.parentElement;
                parent && parent !== wrapper;
                parent = parent.parentElement
            ) {
                if (
                    !['auto', 'scroll'].includes(
                        document.defaultView.getComputedStyle(parent).overflowY
                    )
                )
                    continue;
                const bounds = parent.getBoundingClientRect(),
                    rect = el.getBoundingClientRect();
                if (rect.bottom > bounds.bottom)
                    parent.scrollTop += rect.bottom - bounds.bottom + 8;
                if (rect.top < bounds.top)
                    parent.scrollTop -= bounds.top - rect.top + 8;
            }
            selection.select(el, {
                cursorPlacement: el.matches('input, button')
                    ? 'bottom-right'
                    : 'top-left',
            });
            await pause(650, signal);
        };
        const panel = (root) =>
            root.querySelector('flowbite-dropdown-content').firstElementChild;
        const choose = async (root) => {
            const link =
                [...panel(root).querySelectorAll('a,button')].filter(
                    (el) => el.closest('flowbite-dropdown') === root
                )[1] || panel(root).querySelector('a,button');
            if (link) {
                await highlight(link);
                await perform(root, 'press', [
                    link.textContent.replace(/\s+/g, ' ').trim(),
                ]);
            }
        };
        // A cancelable SDK event fires before its state is applied. Restore
        // after that action completes if the preview is stopped in the event.
        const onAbort = () => queueMicrotask(restore);
        signal.addEventListener('abort', onAbort, { once: true });
        try {
            if (navigation && navigation.getClientRects().length && navHidden) {
                await highlight(navigation);
                await act('Toggle dropdown navigation', 'button', 'press');
                await pause(350, signal);
            }
            for (const root of roots.filter(
                (root) => !root.parentElement.closest('flowbite-dropdown')
            )) {
                if (signal.aborted) break;
                const trigger = root.firstElementChild;
                await highlight(trigger);
                await perform(root, 'setOpen', [true]);
                await pause(400, signal);
                if (signal.aborted) break;
                await highlight(panel(root));
                const nested = root.querySelector('flowbite-dropdown');
                const fields = [
                    ...panel(root).querySelectorAll(
                        'input[type="checkbox"], input[type="radio"]'
                    ),
                ];
                const search = panel(root).querySelector(
                    '[data-dropdown-search]'
                );
                if (nested) {
                    await highlight(nested.firstElementChild);
                    await perform(nested, 'setOpen', [true]);
                    await pause(350, signal);
                    await choose(nested);
                } else if (calendar && root.contains(calendar)) {
                    const inputs = calendar.querySelectorAll('input');
                    const day = new Date();
                    day.setDate(day.getDate() + 7);
                    const format = (date) =>
                        `${date.getFullYear()}-${String(
                            date.getMonth() + 1
                        ).padStart(2, '0')}-${String(date.getDate()).padStart(
                            2,
                            '0'
                        )}`;
                    const start = format(day);
                    day.setDate(day.getDate() + 7);
                    const end = format(day);
                    for (let i = 0; i < 2 && !signal.aborted; i++) {
                        await highlight(inputs[i]);
                        await act(
                            'Dropdown date range',
                            'flowbite-datepicker',
                            'setOpen',
                            [true, i]
                        );
                        const value = i ? end : start;
                        await act(
                            'Dropdown date range',
                            'flowbite-datepicker',
                            'setMonth',
                            [value.slice(0, 7), i]
                        );
                        await pause(300, signal);
                        const [year, month, date] = value
                            .split('-')
                            .map(Number);
                        const cell = inputs[
                            i
                        ].datepicker.pickerElement.querySelector(
                            `[data-date="${+new Date(year, month - 1, date)}"]`
                        );
                        await highlight(cell || inputs[i]);
                        await act(
                            'Dropdown date range',
                            'flowbite-datepicker',
                            'setValue',
                            [[start, i ? end : start]]
                        );
                        await pause(400, signal);
                    }
                    await act(
                        'Dropdown date range',
                        'flowbite-datepicker',
                        'setOpen',
                        [false]
                    );
                } else if (fields.length) {
                    if (search) {
                        await highlight(search);
                        const match = fields[1] || fields[0];
                        const query = match
                            .getAttribute('aria-label')
                            .split(' ')[0];
                        await perform(root, 'setText', [search.id, query]);
                        await pause(350, signal);
                    }
                    const available = fields.filter(
                        (el) => !el.closest('[hidden]')
                    );
                    for (const field of available.slice(0, search ? 1 : 2)) {
                        if (signal.aborted) break;
                        await highlight(
                            field.closest('li') || field.parentElement
                        );
                        await perform(root, 'setChecked', [
                            field.id,
                            field.type === 'radio' ? true : !field.checked,
                        ]);
                        await pause(500, signal);
                    }
                } else await choose(root);
                if (signal.aborted) break;
                await pause(450, signal);
                await perform(root, 'setOpen', [false]);
                selection.clear();
                await pause(300, signal);
            }
        } finally {
            signal.removeEventListener('abort', onAbort);
            restore();
            selection.destroy();
        }
    };
}
