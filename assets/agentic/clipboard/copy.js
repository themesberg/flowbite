export function readClipboardValue(control) {
    const target = control.ownerDocument.getElementById(
        control.dataset.clipboardTarget
    );
    if (!target) throw new Error('The copy source is unavailable.');
    if (control.dataset.clipboardMode === 'value') return target.value;
    // The DOM already decodes HTML entities once. Preserve code whitespace.
    if (control.dataset.clipboardMode === 'code') return target.textContent;
    return target.textContent.replace(/\s+/g, ' ').trim();
}

export function connectClipboards(root = document, options = {}) {
    const page = root.ownerDocument || root;
    const writeText =
        options.writeText ||
        ((text) => {
            const clipboard = page.defaultView.navigator.clipboard;
            if (!clipboard?.writeText)
                throw new Error('Clipboard access is unavailable.');
            return clipboard.writeText(text);
        });
    return Array.from(
        root.querySelectorAll('ui-button[data-clipboard-target]'),
        (control) => {
            const button = control.querySelector('button');
            const status = control.querySelector('[data-clipboard-status]');
            const tooltip =
                options.tooltip?.(control) || control.closest('ui-tooltip');
            // Tooltip and dialog content can be portaled outside the component.
            const feedback = Array.from(
                page.querySelectorAll('[data-clipboard-owner]')
            ).filter(
                (node) =>
                    node.dataset.clipboardOwner ===
                    control.dataset.clipboardTarget
            );
            const initialTitle = button.getAttribute('title');
            let state = 'default';
            let deadline = 0;
            let timer;
            let revision = 0;
            const render = (next) => {
                state = next;
                feedback.forEach((node) => {
                    const hidden = node.dataset.clipboardState !== state;
                    node.classList.toggle('invisible', hidden);
                    node.setAttribute('aria-hidden', String(hidden));
                });
                status.textContent =
                    state === 'success'
                        ? 'Copied to clipboard.'
                        : state === 'error'
                        ? 'Unable to copy. Try again.'
                        : '';
                if (state === 'error')
                    button.setAttribute('title', 'Unable to copy. Try again.');
                else if (initialTitle === null) button.removeAttribute('title');
                else button.setAttribute('title', initialTitle);
            };
            const scheduleReset = (delay) => {
                clearTimeout(timer);
                deadline = Date.now() + delay;
                timer = setTimeout(() => {
                    render('default');
                    deadline = 0;
                    tooltip?.api.setOpen(false);
                }, delay);
            };
            const restore = (
                saved = { state: 'default', deadline: 0, open: false }
            ) => {
                revision++;
                clearTimeout(timer);
                deadline = 0;
                const expired =
                    saved.deadline > 0 && saved.deadline <= Date.now();
                render(expired ? 'default' : saved.state);
                tooltip?.api.setOpen(expired ? false : saved.open);
                if (!expired && saved.deadline)
                    scheduleReset(saved.deadline - Date.now());
            };
            const onAction = (event) => {
                const operation = ++revision;
                clearTimeout(timer);
                deadline = 0;
                render('default');
                let copying;
                try {
                    // Invoke during dispatch to retain the browser's user activation.
                    copying = Promise.resolve(
                        writeText(readClipboardValue(control), event.detail)
                    );
                } catch {
                    copying = Promise.reject(
                        new Error('Unable to copy. Try again.')
                    );
                }
                const finished = copying.then(
                    () => {
                        if (operation !== revision) return;
                        render('success');
                        tooltip?.api.setOpen(true);
                        scheduleReset(2000);
                    },
                    () => {
                        if (operation === revision) {
                            render('error');
                            tooltip?.api.setOpen(true);
                            scheduleReset(2000);
                        }
                        // Do not put clipboard contents into an error or action result.
                        throw new Error('Unable to copy. Try again.');
                    }
                );
                event.detail.waitUntil(finished);
                // UI SDK receives the rejection; avoid a separate unhandled promise.
                finished.catch(() => undefined);
            };
            control.addEventListener('action', onAction);
            return {
                element: control,
                snapshot: () => ({
                    state,
                    deadline,
                    open: tooltip?.api.isOpen() || false,
                }),
                restore,
                destroy: () => {
                    restore();
                    control.removeEventListener('action', onAction);
                },
            };
        }
    );
}
