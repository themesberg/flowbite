import { connectQRCodes } from '../assets/agentic/qr-code/qr-code';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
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

export function createQRCodeSimulation(wrapper) {
    const agent = createAgent();
    const document = wrapper.ownerDocument;
    const controls = connectQRCodes(wrapper, {
        writeText: (text, details) => {
            if (details.source === 'agent') return Promise.resolve();
            const clipboard = document.defaultView.navigator.clipboard;
            if (!clipboard?.writeText)
                throw new Error('Clipboard access is unavailable.');
            return clipboard.writeText(text);
        },
    });
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const saved = controls.clipboards.map((item) => [
            item,
            item.snapshot(),
        ]);
        const expired = wrapper.querySelector('[data-qr-expired]');
        const wasHidden = expired?.classList.contains('hidden');
        const root =
            wrapper.querySelector('flowbite-qr-code').firstElementChild;
        const status = root.dataset.qrStatus;
        const restore = () => {
            selection.clear();
            saved.forEach(([item, state]) => item.restore(state));
            expired?.classList.toggle('hidden', wasHidden);
            root.dataset.qrStatus = status;
        };
        const highlight = async (target, small = false) => {
            if (signal.aborted) return;
            selection.select(target, {
                cursorPlacement: small ? 'bottom-right' : 'top-left',
            });
            await pause(750, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            const [entry] = await agent.query({ kind: 'flowbite-qr-code' });
            if (!entry || signal.aborted) return;
            await highlight(root);
            for (const control of wrapper.querySelectorAll('ui-button')) {
                if (signal.aborted) break;
                const target = control.querySelector('button, a');
                const item = (await agent.query({ kind: 'button' })).find(
                    (item) => elementOf(item.ref) === target
                );
                if (!item || item.disabled) continue;
                await highlight(target, target.matches('button'));
                if (signal.aborted) break;
                const result = await agent.act(
                    { steps: [{ ref: item.ref, action: 'press' }] },
                    { signal }
                );
                if (!result.ok && !signal.aborted)
                    throw new Error(
                        result.error?.message ||
                            'Unable to use this QR code control.'
                    );
                if (signal.aborted) break;
                if (control.hasAttribute('data-qr-refresh')) {
                    expired.classList.add('hidden');
                    root.dataset.qrStatus = 'ready';
                    await highlight(root);
                } else await pause(700, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
