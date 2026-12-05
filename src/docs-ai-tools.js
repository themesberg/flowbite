export async function fetchDocsMarkdown(url, fetcher = fetch) {
    const response = await fetcher(url);
    if (!response.ok) throw new Error('Unable to load page Markdown.');

    const markdown = await response.text();
    // A static host may return its HTML fallback with a 200 status.
    if (!markdown.trimStart().startsWith('# ')) {
        throw new Error('The Markdown response is not a documentation page.');
    }
    return markdown;
}

export async function copyDocsText(text) {
    try {
        if (navigator.clipboard) {
            await navigator.clipboard.writeText(text);
            return;
        }
    } catch {
        // Keep copying available when the browser blocks the Clipboard API.
    }

    const focused = document.activeElement;
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.readOnly = true;
    textarea.style.cssText = 'position:fixed;inset:0;opacity:0;';
    document.body.appendChild(textarea);
    try {
        textarea.focus({ preventScroll: true });
        textarea.select();
        if (!document.execCommand('copy')) {
            throw new Error('Clipboard access is unavailable.');
        }
    } finally {
        textarea.remove();
        focused?.focus({ preventScroll: true });
    }
}

export function initiateDocsAiTools(root = document) {
    root.querySelectorAll('[data-docs-ai-tools]').forEach((section) => {
        const button = section.querySelector('[data-docs-copy-markdown]');
        const label = section.querySelector('[data-docs-copy-label]');
        const icon = section.querySelector('[data-docs-copy-icon]');
        const copiedIcon = section.querySelector('[data-docs-copied-icon]');
        const copyingIcon = section.querySelector('[data-docs-copying-icon]');
        const status = section.querySelector('[data-docs-copy-status]');
        const error = section.querySelector('[data-docs-copy-error]');
        let markdown;
        let resetTimer;

        button.addEventListener('click', async () => {
            if (button.disabled) return;
            clearTimeout(resetTimer);
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
            label.textContent = 'Copying';
            icon.classList.add('hidden');
            copyingIcon?.classList.remove('hidden');
            copiedIcon.classList.add('hidden');
            error.classList.add('hidden');
            status.textContent = '';
            try {
                markdown ??= await fetchDocsMarkdown(
                    button.dataset.docsCopyMarkdown
                );
                await copyDocsText(markdown);
                label.textContent = 'Copied';
                icon.classList.add('hidden');
                copiedIcon.classList.remove('hidden');
                status.textContent = 'Page Markdown copied to clipboard.';
                resetTimer = setTimeout(() => {
                    label.textContent = 'Copy as markdown';
                    icon.classList.remove('hidden');
                    copiedIcon.classList.add('hidden');
                }, 2000);
            } catch {
                label.textContent = 'Copy as markdown';
                icon.classList.remove('hidden');
                error.classList.remove('hidden');
                status.textContent =
                    'Could not copy. Open the Markdown file to copy it.';
            } finally {
                copyingIcon?.classList.add('hidden');
                button.disabled = false;
                button.removeAttribute('aria-busy');
            }
        });
    });
}
