import { createChange, definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import '@ui-sdk/web/button';
import { Dropdown } from 'flowbite';

// Reuse Flowbite's positioning and the original native controls. There is only
// one dropdown instance; UI SDK exposes its state and actions to agents.
export const flowbiteDropdown = definePrimitive({
    name: 'flowbite-dropdown',
    options: {
        onOpenChange: 'callback',
        onValueChange: 'callback',
        onAction: 'callback',
    },
    state: () => ({ open: false, value: {}, items: [], disabled: false }),
    api: (context) => {
        const change = createChange(context);
        let host,
            trigger,
            panel,
            dropdown,
            timer,
            writing = false;
        const controls = () =>
            [...panel.querySelectorAll('a, button, input')].filter(
                (el) =>
                    el.closest('flowbite-dropdown') === host &&
                    !el.closest('flowbite-datepicker')
            );
        const label = (el) =>
            el.getAttribute('aria-label') || el.textContent.trim();
        const values = () =>
            Object.fromEntries(
                controls()
                    .filter((el) => el.matches('input'))
                    .map((el) => [
                        el.id,
                        el.matches('[type="checkbox"], [type="radio"]')
                            ? el.checked
                            : el.value,
                    ])
            );
        const filter = () => {
            const search = panel.querySelector('[data-dropdown-search]');
            if (!search) return;
            const query = search.value.trim().toLocaleLowerCase();
            panel.querySelectorAll('ul > li').forEach((row) => {
                row.hidden = !row.textContent
                    .toLocaleLowerCase()
                    .includes(query);
            });
        };
        const sync = () => {
            trigger.setAttribute('aria-expanded', String(dropdown.isVisible()));
            context.store.set({
                open: dropdown.isVisible(),
                value: values(),
                disabled: trigger.disabled,
                items: controls().map((el) => ({
                    id: el.id,
                    label: label(el),
                    type: el.type || 'link',
                    value: el.id,
                    disabled:
                        el.disabled ||
                        el.getAttribute('aria-disabled') === 'true',
                    ...(el.matches('input')
                        ? { textValue: el.value, checked: el.checked }
                        : {}),
                    hidden: !!el.closest('[hidden]'),
                })),
            });
        };
        const apply = (open) => {
            writing = true;
            try {
                if (open !== dropdown.isVisible())
                    open ? dropdown.show() : dropdown.hide();
                if (!open)
                    host.querySelectorAll('flowbite-dropdown').forEach(
                        (child) => child.api?.setOpen(false)
                    );
            } finally {
                writing = false;
            }
            sync();
        };
        const setOpen = (open, event) => {
            clearTimeout(timer);
            if (typeof open !== 'boolean')
                throw new Error('Use true or false for open.');
            if (trigger.disabled) throw new Error('This dropdown is disabled.');
            if (change('open', open, { reason: 'set-open', event }))
                apply(open);
        };
        const control = (id) => {
            if (!dropdown.isVisible())
                throw new Error('Open the dropdown first.');
            const matches = controls().filter(
                (el) => el.id === id || label(el) === id
            );
            if (matches.length !== 1)
                throw new Error(
                    'Use an unambiguous item ID or label from the snapshot.'
                );
            const el = matches[0];
            if (
                el.disabled ||
                el.readOnly ||
                el.getAttribute('aria-disabled') === 'true' ||
                el.closest('[hidden]')
            )
                throw new Error('This item is unavailable.');
            return el;
        };
        const writeValues = (next) => {
            controls()
                .filter((el) => el.matches('input'))
                .forEach((el) => {
                    if (!(el.id in next)) return;
                    if (el.matches('[type="checkbox"], [type="radio"]'))
                        el.checked = next[el.id];
                    else el.value = next[el.id];
                });
            filter();
            sync();
        };
        const updateValue = (el, value) => {
            const next = values();
            if (el.type === 'radio' && value)
                controls()
                    .filter(
                        (other) =>
                            other.type === 'radio' && other.name === el.name
                    )
                    .forEach((other) => {
                        next[other.id] = false;
                    });
            next[el.id] = value;
            if (!change('value', next, { reason: 'set-value' })) return;
            writing = true;
            try {
                writeValues(next);
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            } finally {
                writing = false;
            }
        };
        return {
            isOpen: () => dropdown.isVisible(),
            getValue: values,
            getItems: () => context.store.get().items,
            setOpen,
            setChecked: (id, checked) => {
                const el = control(id);
                if (
                    !el.matches(
                        'input[type="checkbox"], input[type="radio"]'
                    ) ||
                    typeof checked !== 'boolean'
                )
                    throw new Error(
                        'Choose a checkbox or radio and a boolean value.'
                    );
                updateValue(el, checked);
            },
            setText: (id, value) => {
                const el = control(id);
                if (
                    !el.matches(
                        'input[type="text"], input[type="search"], input[type="email"]'
                    ) ||
                    typeof value !== 'string'
                )
                    throw new Error('Choose a text field and a string value.');
                updateValue(el, value);
            },
            press: (id) => {
                const el = control(id);
                if (!el.matches('a, button'))
                    throw new Error('Choose a link or action button.');
                el.click();
            },
            restoreValue: writeValues,
            bind: (root) => {
                host = root;
                trigger = host.firstElementChild;
                panel = host.querySelector(
                    'flowbite-dropdown-content'
                ).firstElementChild;
                trigger.setAttribute('aria-controls', panel.id);
                trigger.setAttribute(
                    'aria-label',
                    host.getAttribute('aria-label')
                );
                trigger.setAttribute(
                    'aria-haspopup',
                    panel.querySelector('input') ? 'dialog' : 'menu'
                );
                panel.setAttribute(
                    'role',
                    panel.querySelector('input') ? 'dialog' : 'menu'
                );
                controls()
                    .filter((el) => el.matches('a, button'))
                    .forEach((el) => el.setAttribute('role', 'menuitem'));
                const externalChange = (open) => {
                    if (writing) return;
                    if (
                        !change('open', open, { reason: 'outside-press' }) &&
                        context.store.get().open !== open
                    )
                        apply(!open);
                    else {
                        if (!open)
                            host.querySelectorAll('flowbite-dropdown').forEach(
                                (child) => child.api?.setOpen(false)
                            );
                        sync();
                    }
                };
                dropdown = new Dropdown(panel, trigger, {
                    triggerType: 'none',
                    placement: host.getAttribute('placement') || 'bottom',
                    offsetDistance: Number(
                        host.getAttribute('offset-distance') ?? 10
                    ),
                    offsetSkidding: Number(
                        host.getAttribute('offset-skidding') ?? 0
                    ),
                    ignoreClickOutsideClass:
                        host.getAttribute('ignore-click-outside-class') ||
                        false,
                    onShow: () => externalChange(true),
                    onHide: () => externalChange(false),
                });
                const listeners = [];
                const on = (el, name, fn) => {
                    el.addEventListener(name, fn);
                    listeners.push(() => el.removeEventListener(name, fn));
                };
                on(trigger, 'click', (event) =>
                    setOpen(!dropdown.isVisible(), event)
                );
                if (host.getAttribute('trigger') === 'hover') {
                    const delay = Number(host.getAttribute('delay') ?? 300);
                    for (const el of [trigger, panel]) {
                        on(el, 'mouseenter', (event) => {
                            clearTimeout(timer);
                            timer = setTimeout(
                                () => setOpen(true, event),
                                delay
                            );
                        });
                        on(el, 'mouseleave', (event) => {
                            clearTimeout(timer);
                            timer = setTimeout(
                                () => setOpen(false, event),
                                delay
                            );
                        });
                    }
                }
                const inputChange = (event) => {
                    if (writing || !controls().includes(event.target)) return;
                    const previous = context.store.get().value;
                    if (!change('value', values(), { reason: 'input', event }))
                        writeValues(previous);
                    filter();
                    sync();
                };
                on(panel, 'input', inputChange);
                on(panel, 'change', inputChange);
                on(panel, 'click', (event) => {
                    const el = event.target.closest('a, button');
                    if (!el || !controls().includes(el)) return;
                    if (
                        el.disabled ||
                        el.getAttribute('aria-disabled') === 'true' ||
                        dispatch(
                            context,
                            'onAction',
                            { id: el.id, label: label(el) },
                            { reason: 'item-press', event }
                        )
                    ) {
                        event.preventDefault();
                        return;
                    }
                    setOpen(false, event);
                    host.parentElement
                        .closest('flowbite-dropdown')
                        ?.api.setOpen(false);
                });
                on(host, 'keydown', (event) => {
                    if (event.target.closest('flowbite-dropdown') !== host)
                        return;
                    if (event.key === 'Escape' && dropdown.isVisible()) {
                        event.preventDefault();
                        event.stopPropagation();
                        setOpen(false, event);
                        trigger.focus({ preventScroll: true });
                        return;
                    }
                    if (event.target.matches('input, textarea')) return;
                    if (
                        !['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(
                            event.key
                        )
                    )
                        return;
                    event.preventDefault();
                    event.stopPropagation();
                    setOpen(true, event);
                    const items = controls().filter(
                        (el) => !el.disabled && !el.closest('[hidden]')
                    );
                    const current = items.indexOf(event.target);
                    const index =
                        event.key === 'Home'
                            ? 0
                            : event.key === 'End'
                            ? items.length - 1
                            : current < 0 && event.key === 'ArrowUp'
                            ? items.length - 1
                            : (current +
                                  (event.key === 'ArrowUp' ? -1 : 1) +
                                  items.length) %
                              items.length;
                    items[index]?.focus({ preventScroll: true });
                });
                sync();
                if (host.hasAttribute('default-open')) apply(true);
                const observer = new MutationObserver(sync);
                observer.observe(panel, {
                    subtree: true,
                    attributes: true,
                    attributeFilter: ['disabled', 'readonly', 'aria-disabled'],
                });
                observer.observe(trigger, {
                    attributes: true,
                    attributeFilter: ['disabled'],
                });
                return () => {
                    clearTimeout(timer);
                    observer.disconnect();
                    listeners.forEach((off) => off());
                    writing = true;
                    if (dropdown.isVisible()) dropdown.hide();
                    dropdown.destroyAndRemoveInstance();
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            role: 'button',
            bind: (el, part) => part.api.bind(el.closest('flowbite-dropdown')),
        }),
        description: slot({}),
    }),
    agent: {
        actions: ['setOpen', 'press', 'setChecked', 'setText'],
        items: (api) => api.getItems().filter((item) => !item.hidden),
    },
});

createParts(flowbiteDropdown, {
    root: {
        tag: 'flowbite-dropdown',
        target: (el) => el.firstElementChild,
        display: 'inline-flex',
        api: [
            'isOpen',
            'getValue',
            'getItems',
            'setOpen',
            'press',
            'setChecked',
            'setText',
            'restoreValue',
        ],
    },
    description: {
        tag: 'flowbite-dropdown-content',
        target: (el) => el.firstElementChild,
        display: 'contents',
    },
});

export function initDropdownNavigation(root = document) {
    return [...root.querySelectorAll('[data-dropdown-navigation-toggle]')].map(
        (button) => {
            const panel = button.ownerDocument.getElementById(
                button.dataset.dropdownNavigationToggle
            );
            const toggle = () => {
                panel.classList.toggle('hidden');
                button.setAttribute(
                    'aria-expanded',
                    String(!panel.classList.contains('hidden'))
                );
            };
            const control = button.closest('ui-button');
            control.addEventListener('action', toggle);
            return () => control.removeEventListener('action', toggle);
        }
    );
}
