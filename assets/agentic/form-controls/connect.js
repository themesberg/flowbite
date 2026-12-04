import {
    Dropdown,
    Collapse,
    InputCounter,
    Modal,
    Drawer,
    Tooltip,
} from 'flowbite';

// Keep Flowbite's native markup and controllers. The form adapter makes the
// same controls available to agents, so each interaction has one owner.
const connected = new WeakMap();
export function connectFormControls(root = document, options = {}) {
    if (connected.has(root)) return connected.get(root);
    const document = root.ownerDocument || root;
    const popups = [],
        counters = [],
        cleanups = [],
        feedback = [],
        tooltips = [];
    const find = (id) => document.getElementById(id);
    const listen = (element, type, callback) => {
        element.addEventListener(type, callback);
        cleanups.push(() => element.removeEventListener(type, callback));
    };
    const sync = (element) => element.closest('flowbite-form')?.api?.sync();
    const register = (kind, panel, trigger, instance, isOpen, setOpen) => {
        const update = () => {
            trigger.setAttribute('aria-expanded', String(isOpen()));
            sync(trigger);
        };
        trigger.setAttribute('aria-controls', panel.id);
        trigger.setAttribute('aria-expanded', String(isOpen()));
        popups.push({ kind, panel, trigger, instance, isOpen, setOpen });
        instance.updateOnShow?.(update);
        instance.updateOnHide?.(update);
        instance.updateOnExpand?.(update);
        instance.updateOnCollapse?.(update);
        cleanups.push(() => instance.destroyAndRemoveInstance());
        return update;
    };
    root.querySelectorAll('[data-form-dropdown-toggle]').forEach((trigger) => {
        const panel = find(trigger.dataset.formDropdownToggle);
        const dropdown = new Dropdown(panel, trigger, {
            placement: trigger.dataset.formDropdownPlacement || 'bottom',
            triggerType: 'click',
            offsetDistance: Number(
                trigger.dataset.formDropdownOffsetDistance || 10
            ),
            offsetSkidding: Number(
                trigger.dataset.formDropdownOffsetSkidding || 0
            ),
        });
        register(
            'dropdown',
            panel,
            trigger,
            dropdown,
            () => dropdown.isVisible(),
            (open) => (open ? dropdown.show() : dropdown.hide())
        );
        panel
            .querySelectorAll('[data-form-close]')
            .forEach((button) =>
                listen(button, 'click', () => dropdown.hide())
            );
    });
    root.querySelectorAll('[data-form-collapse-toggle]').forEach((trigger) => {
        const panel = find(trigger.dataset.formCollapseToggle);
        const collapse = new Collapse(panel, trigger);
        register(
            'collapse',
            panel,
            trigger,
            collapse,
            () => !panel.classList.contains('hidden'),
            (open) => (open ? collapse.expand() : collapse.collapse())
        );
    });
    const panelIds = new Set();
    root.querySelectorAll(
        '[data-form-modal-target], [data-form-drawer-target]'
    ).forEach((trigger) => {
        const kind = trigger.hasAttribute('data-form-modal-target')
            ? 'modal'
            : 'drawer';
        const id = trigger.getAttribute(`data-form-${kind}-target`);
        if (panelIds.has(id)) return;
        panelIds.add(id);
        const panel = find(id);
        const instance =
            kind === 'modal'
                ? new Modal(panel, {
                      placement: panel.dataset.formModalPlacement || 'center',
                      backdrop: panel.dataset.formModalBackdrop || 'dynamic',
                  })
                : new Drawer(panel, {
                      placement: trigger.dataset.formDrawerPlacement || 'left',
                      bodyScrolling:
                          trigger.dataset.formDrawerBodyScrolling === 'true',
                  });
        const isOpen = () => instance.isVisible();
        const setOpen = (open) => (open ? instance.show() : instance.hide());
        register(kind, panel, trigger, instance, isOpen, setOpen);
        for (const action of ['show', 'hide', 'toggle']) {
            root.querySelectorAll(`[data-form-${kind}-${action}]`).forEach(
                (button) => {
                    if (
                        button.getAttribute(`data-form-${kind}-${action}`) !==
                        id
                    )
                        return;
                    listen(button, 'click', () => {
                        const open =
                            action === 'show' ||
                            (action === 'toggle' && !isOpen());
                        setOpen(open);
                        (open ? panel : trigger).focus({ preventScroll: true });
                    });
                }
            );
        }
    });
    root.querySelectorAll('[data-form-input-counter]').forEach((input) => {
        const controls = [
            ...root.querySelectorAll(
                '[data-form-input-counter-increment], [data-form-input-counter-decrement]'
            ),
        ];
        const increment = controls.find(
            (button) => button.dataset.formInputCounterIncrement === input.id
        );
        const decrement = controls.find(
            (button) => button.dataset.formInputCounterDecrement === input.id
        );
        const number = (attribute) =>
            input.hasAttribute(attribute)
                ? Number(input.getAttribute(attribute))
                : null;
        const instance = new InputCounter(input, increment, decrement, {
            minValue: number('data-form-input-counter-min'),
            maxValue: number('data-form-input-counter-max'),
            onIncrement: () => sync(input),
            onDecrement: () => sync(input),
        });
        counters.push({ input, increment, decrement, instance });
        cleanups.push(() => instance.destroyAndRemoveInstance());
    });
    root.querySelectorAll('[data-form-tooltip-target]').forEach((trigger) => {
        const instance = new Tooltip(
            find(trigger.dataset.formTooltipTarget),
            trigger,
            {
                placement: trigger.dataset.formTooltipPlacement || 'top',
                triggerType: trigger.dataset.formTooltipTrigger || 'hover',
            }
        );
        tooltips.push(instance);
        cleanups.push(() => instance.destroyAndRemoveInstance());
    });
    root.querySelectorAll('[data-form-copy-to-clipboard-target]').forEach(
        (trigger) => {
            const target = find(trigger.dataset.formCopyToClipboardTarget);
            const defaults = [
                ...root.querySelectorAll('[data-form-copy-default]'),
            ].filter((el) => el.dataset.formCopyDefault === trigger.id);
            const successes = [
                ...root.querySelectorAll('[data-form-copy-success]'),
            ].filter((el) => el.dataset.formCopySuccess === trigger.id);
            const tooltip = tooltips.find(
                (instance) => instance._triggerEl === trigger
            );
            let timer;
            const reset = () => {
                clearTimeout(timer);
                defaults.forEach((el) => el.classList.remove('hidden'));
                successes.forEach((el) => el.classList.add('hidden'));
                tooltip?.hide();
            };
            feedback.push(reset);
            cleanups.push(reset);
            listen(trigger, 'click', async () => {
                const writeText =
                    options.writeText ||
                    ((text) =>
                        document.defaultView.navigator.clipboard.writeText(
                            text
                        ));
                try {
                    await writeText(target.value);
                    defaults.forEach((el) => el.classList.add('hidden'));
                    successes.forEach((el) => el.classList.remove('hidden'));
                    tooltip?.show();
                    clearTimeout(timer);
                    timer = setTimeout(reset, 2000);
                    trigger.dispatchEvent(
                        new CustomEvent('copied', {
                            bubbles: true,
                            detail: { value: target.value },
                        })
                    );
                } catch (error) {
                    trigger.dispatchEvent(
                        new CustomEvent('copyerror', {
                            bubbles: true,
                            detail: { error },
                        })
                    );
                }
            });
        }
    );
    root.querySelectorAll('[data-form-file-trigger]').forEach((trigger) => {
        // A label already activates its associated input using the browser.
        if (trigger.localName !== 'label')
            listen(trigger, 'click', () =>
                find(trigger.dataset.formFileTrigger).click()
            );
        if (trigger.localName === 'label')
            listen(trigger, 'keydown', (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                find(trigger.dataset.formFileTrigger).click();
            });
    });
    const result = {
        popups,
        counters,
        tooltips,
        resetFeedback() {
            feedback.forEach((reset) => reset());
        },
        destroy() {
            cleanups.reverse().forEach((cleanup) => cleanup());
            connected.delete(root);
        },
    };
    connected.set(root, result);
    return result;
}
