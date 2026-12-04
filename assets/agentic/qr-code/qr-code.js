import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';
import '@ui-sdk/web/button';
import { Tooltip } from 'flowbite';
import { connectClipboards } from '../clipboard/copy';

export const flowbiteQRCode = definePrimitive({
    name: 'flowbite-qr-code',
    state: () => ({ value: {}, readOnly: true }),
    api: (context) => {
        let root;
        const sync = () => {
            const code = root.matches('[data-qr-value]')
                ? root
                : root.querySelector('[data-qr-value]');
            const description = root.cloneNode(true);
            description
                .querySelectorAll('svg, button, [role="tooltip"], .sr-only')
                .forEach((el) => el.remove());
            context.store.set({
                value: {
                    payload: code?.dataset.qrValue || '',
                    correctionLevel: code?.dataset.qrLevel || 'M',
                    status: root.dataset.qrStatus || 'ready',
                    description: description.textContent
                        .replace(/\s+/g, ' ')
                        .trim(),
                },
            });
        };
        return {
            sync,
            bind: (element) => {
                root = element;
                const observer = new MutationObserver(sync);
                observer.observe(root, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'data-qr-value',
                        'data-qr-level',
                        'data-qr-status',
                        'aria-label',
                    ],
                });
                sync();
                return () => observer.disconnect();
            },
        };
    },
    slots: (slot) => ({
        root: slot({
            role: 'group',
            bind: (element, part) => part.api.bind(element),
        }),
    }),
});

createParts(flowbiteQRCode, {
    root: {
        tag: 'flowbite-qr-code',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['sync'],
    },
});

export function connectQRCodes(root = document, options = {}) {
    const codes = root.matches?.('flowbite-qr-code')
        ? [root]
        : [...root.querySelectorAll('flowbite-qr-code')];
    const tooltips = new Map();
    codes
        .flatMap((code) => [
            ...code.querySelectorAll('ui-button[data-clipboard-target]'),
        ])
        .forEach((control) => {
            const button = control.querySelector('button');
            const page = button.ownerDocument;
            const panel = page.getElementById(control.dataset.qrTooltip);
            if (!panel) return;
            const tooltip = new Tooltip(
                panel,
                button,
                { triggerType: 'hover' },
                { id: panel.id, override: true }
            );
            tooltips.set(control, tooltip);
        });
    const clipboards = codes.flatMap((code) =>
        connectClipboards(code, {
            ...options,
            tooltip: (control) => {
                const tooltip = tooltips.get(control);
                return (
                    tooltip && {
                        api: {
                            isOpen: () => tooltip.isVisible(),
                            setOpen: (open) =>
                                open ? tooltip.show() : tooltip.hide(),
                        },
                    }
                );
            },
        })
    );
    return {
        clipboards,
        destroy: () => {
            clipboards.forEach((clipboard) => clipboard.destroy());
            tooltips.forEach((tooltip) => tooltip.destroyAndRemoveInstance());
        },
    };
}
