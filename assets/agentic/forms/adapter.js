import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

// Keep native controls and their sibling selectors, labels, and validation.
export const flowbiteForm = definePrimitive({
    name: 'flowbite-form',
    options: { onValueChange: 'callback', onAction: 'callback' },
    state: () => ({ value: {} }),
    api: (context) => {
        let host;
        let writing = false;
        let previous = new Map();
        const controls = () =>
            [
                ...host.querySelectorAll(
                    'input, textarea, select, button, a[data-form-action]'
                ),
            ].filter(
                (el) =>
                    el.closest('flowbite-form') === host &&
                    !el.closest('flowbite-datepicker') &&
                    el.type !== 'hidden'
            );
        const isCheckable = (el) =>
            el.matches('input[type="checkbox"], input[type="radio"]');
        const disabled = (el) => el.matches(':disabled');
        const text = (value) => value.replace(/\s+/g, ' ').trim();
        const referencedText = (el, attribute) =>
            (el.getAttribute(attribute) || '')
                .split(/\s+/)
                .map(
                    (id) =>
                        el.ownerDocument.getElementById(id)?.textContent || ''
                )
                .join(' ')
                .trim();
        const label = (el) =>
            text(
                referencedText(el, 'aria-labelledby') ||
                    el.getAttribute('aria-label') ||
                    text(
                        [...(el.labels || [])]
                            .map((item) => item.textContent)
                            .join(' ')
                    ) ||
                    text(el.textContent || '') ||
                    el.name ||
                    el.id
            );
        const value = (el) => {
            if (el.type === 'password') return null;
            if (el.type === 'file')
                return [...el.files].map(({ name, size, type }) => ({
                    name,
                    size,
                    type,
                }));
            if (isCheckable(el)) return el.checked;
            if (el.matches('select[multiple]'))
                return [...el.selectedOptions].map((option) => option.value);
            return el.value;
        };
        const getItems = () =>
            controls().map((el) => ({
                id: el.id,
                value: el.id,
                label: label(el),
                type:
                    el.getAttribute('role') === 'switch'
                        ? 'switch'
                        : el.type || el.localName,
                name: el.name,
                disabled: disabled(el),
                readOnly: Boolean(el.readOnly),
                required: el.required,
                constraints: Object.fromEntries(
                    ['min', 'max', 'step', 'minlength', 'maxlength', 'pattern']
                        .filter((name) => el.hasAttribute(name))
                        .map((name) => [name, el.getAttribute(name)])
                ),
                ...(el.hasAttribute('data-form-input-counter')
                    ? {
                          counter: {
                              min: el.getAttribute(
                                  'data-form-input-counter-min'
                              ),
                              max: el.getAttribute(
                                  'data-form-input-counter-max'
                              ),
                          },
                      }
                    : {}),
                invalid:
                    el.getAttribute('aria-invalid') === 'true' ||
                    Boolean(el.validity && !el.validity.valid),
                ...(el.hasAttribute('aria-expanded')
                    ? {
                          expanded: el.getAttribute('aria-expanded') === 'true',
                          controls: el.getAttribute('aria-controls'),
                      }
                    : {}),
                ...(el.type === 'file'
                    ? { accept: el.accept, multiple: el.multiple }
                    : {}),
                description: referencedText(el, 'aria-describedby'),
                ...(el.type === 'password'
                    ? { sensitive: true, filled: Boolean(el.value) }
                    : { currentValue: value(el) }),
                ...(el.localName === 'select'
                    ? {
                          options: [...el.options].map((option) => ({
                              label: text(option.textContent),
                              value: option.value,
                              disabled:
                                  option.disabled ||
                                  Boolean(option.closest('optgroup[disabled]')),
                          })),
                      }
                    : {}),
            }));
        const remember = () => {
            previous = new Map(
                controls()
                    .filter((el) => el.type !== 'file')
                    .map((el) => [
                        el,
                        el.matches('select[multiple]')
                            ? value(el)
                            : isCheckable(el)
                            ? el.checked
                            : el.value,
                    ])
            );
        };
        const sync = () => {
            context.store.set({
                // UI SDK normalizes items to labels and IDs. Keep the native
                // field details in value so they remain available to agents.
                value: Object.fromEntries(
                    getItems().map((item) => [item.id, item])
                ),
            });
            remember();
        };
        const control = (id) => {
            const matches = controls().filter((el) => el.id === id);
            if (matches.length !== 1)
                throw new Error('Use a control ID from the form snapshot.');
            const el = matches[0];
            if (
                disabled(el) ||
                el.readOnly ||
                el.getAttribute('aria-disabled') === 'true'
            )
                throw new Error('This control is unavailable.');
            return el;
        };
        const update = (el, next) => {
            if (
                dispatch(
                    context,
                    'onValueChange',
                    { id: el.id, value: next },
                    { reason: 'imperative' }
                )
            )
                return;
            writing = true;
            try {
                if (isCheckable(el)) el.checked = next;
                else if (el.matches('select[multiple]'))
                    [...el.options].forEach((option) => {
                        option.selected = next.includes(option.value);
                    });
                else el.value = next;
                const Event = el.ownerDocument.defaultView.Event;
                el.dispatchEvent(new Event('input', { bubbles: true }));
                el.dispatchEvent(new Event('change', { bubbles: true }));
            } finally {
                writing = false;
                sync();
            }
        };
        const activate = (idOrLabel) => {
            const buttons = controls().filter(
                (el) =>
                    el.matches('button, a[data-form-action]') &&
                    (el.id === idOrLabel || label(el) === idOrLabel)
            );
            if (buttons.length !== 1)
                throw new Error(
                    'Use an unambiguous control ID or button label.'
                );
            control(buttons[0].id).click();
            sync();
        };
        return {
            getItems,
            sync,
            setValue: (id, next) => {
                const el = control(id);
                if (
                    !el.matches(
                        'textarea, select, input:not([type="file"]):not([type="checkbox"]):not([type="radio"])'
                    ) ||
                    (el.matches('select[multiple]')
                        ? !Array.isArray(next) ||
                          !next.every((value) => typeof value === 'string')
                        : typeof next !== 'string')
                )
                    throw new Error(
                        'Use a string value, or an array of option values for a multiple select.'
                    );
                if (
                    el.localName === 'select' &&
                    !(Array.isArray(next) ? next : [next]).every((value) =>
                        [...el.options].some(
                            (option) =>
                                option.value === value &&
                                !option.disabled &&
                                !option.closest('optgroup[disabled]')
                        )
                    )
                )
                    throw new Error(
                        'Choose an enabled option from the snapshot.'
                    );
                update(el, next);
            },
            setChecked: (id, checked) => {
                const el = control(id);
                if (!isCheckable(el) || typeof checked !== 'boolean')
                    throw new Error(
                        'Choose a checkbox, radio, or switch and a boolean value.'
                    );
                update(el, checked);
            },
            focus: (id) => {
                const el = control(id);
                const target = el.getClientRects().length
                    ? el
                    : [
                          ...host.querySelectorAll('[data-form-file-trigger]'),
                      ].find(
                          (trigger) => trigger.dataset.formFileTrigger === id
                      ) || el.labels?.[0];
                target?.focus({ preventScroll: true });
            },
            clearFiles: (id) => {
                const el = control(id);
                if (el.type !== 'file') throw new Error('Choose a file input.');
                if (
                    dispatch(
                        context,
                        'onValueChange',
                        { id, value: [] },
                        { reason: 'clear' }
                    )
                )
                    return;
                writing = true;
                try {
                    el.value = '';
                    const Event = el.ownerDocument.defaultView.Event;
                    el.dispatchEvent(new Event('input', { bubbles: true }));
                    el.dispatchEvent(new Event('change', { bubbles: true }));
                } finally {
                    writing = false;
                    sync();
                }
            },
            press: activate,
            activate,
            bind: (root) => {
                host = root;
                const onInput = (event) => {
                    const el = event.target;
                    if (writing || !controls().includes(el)) return;
                    // File selection stays a native browser operation.
                    if (el.type !== 'file') {
                        const next = el.matches('select[multiple]')
                            ? value(el)
                            : isCheckable(el)
                            ? el.checked
                            : el.value;
                        if (
                            next !== previous.get(el) &&
                            dispatch(
                                context,
                                'onValueChange',
                                { id: el.id, value: next },
                                { reason: 'input', event }
                            )
                        )
                            previous.forEach((value, field) => {
                                if (isCheckable(field)) field.checked = value;
                                else if (field.matches('select[multiple]'))
                                    [...field.options].forEach((option) => {
                                        option.selected = value.includes(
                                            option.value
                                        );
                                    });
                                else field.value = value;
                            });
                    }
                    sync();
                };
                const onClick = (event) => {
                    const button = event.target.closest(
                        'button, a[data-form-action]'
                    );
                    if (!button || !controls().includes(button)) return;
                    if (
                        dispatch(
                            context,
                            'onAction',
                            { id: button.id, label: label(button) },
                            { reason: 'press', event }
                        )
                    ) {
                        event.preventDefault();
                        event.stopImmediatePropagation();
                    }
                    queueMicrotask(() => host.isConnected && sync());
                };
                const onReset = () =>
                    queueMicrotask(() => host.isConnected && sync());
                host.addEventListener('input', onInput);
                host.addEventListener('change', onInput);
                host.addEventListener('click', onClick, true);
                host.addEventListener('reset', onReset);
                const observer = new MutationObserver(sync);
                observer.observe(host, {
                    subtree: true,
                    childList: true,
                    attributes: true,
                    attributeFilter: [
                        'disabled',
                        'readonly',
                        'required',
                        'min',
                        'max',
                        'step',
                        'minlength',
                        'maxlength',
                        'pattern',
                        'accept',
                        'multiple',
                        'aria-expanded',
                        'aria-controls',
                        'aria-invalid',
                        'aria-label',
                        'aria-describedby',
                    ],
                });
                sync();
                return () => {
                    observer.disconnect();
                    host.removeEventListener('input', onInput);
                    host.removeEventListener('change', onInput);
                    host.removeEventListener('click', onClick, true);
                    host.removeEventListener('reset', onReset);
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            bind: (el, part) => part.api.bind(el.closest('flowbite-form')),
        }),
    }),
    agent: {
        actions: [
            'setValue',
            'setChecked',
            'press',
            'activate',
            'focus',
            'clearFiles',
        ],
        items: (api) => api.getItems(),
    },
});

createParts(flowbiteForm, {
    root: {
        tag: 'flowbite-form',
        display: 'contents',
        target: (el) => el.firstElementChild,
        api: [
            'getItems',
            'sync',
            'setValue',
            'setChecked',
            'press',
            'activate',
            'focus',
            'clearFiles',
        ],
    },
});
