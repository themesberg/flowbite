import { copyDocsText } from './docs-ai-tools';
import { withThemeLogo } from './docs-preview-theme';

// Share just the last action with Blocks. Never store a prompt or form data.
const preference = 'flowbite-block-ai-action';
const apps = {
    claude: 'claude://claude.ai/new?q=',
    codex: 'codex://threads/new?prompt=',
    antigravity: 'antigravity://open?prompt=',
    'grok-bot': 'grokbot://app/v1/prompt?text=',
};

function examplePrompt(card, includeSource) {
    let heading = card.previousElementSibling;
    while (heading && !heading.matches('h2,h3,h4,h5,h6')) {
        heading = heading.previousElementSibling;
    }
    const title = (heading || document.querySelector('h1')).textContent
        .replace(/\s*#\s*$/, '')
        .trim();
    const anchor = heading?.querySelector('span[id]')?.id;
    const url = 'https://www.flowbite.com' + location.pathname;
    const theme = document.documentElement.dataset.theme || 'modern';
    const dark =
        card.querySelector('[data-toggle-dark]')?.dataset.toggleDark === 'dark';
    const rtl =
        card.querySelector('.toggle-rtl')?.dataset.toggleDirection === 'rtl';
    const sdk =
        card
            .querySelector('[data-toggle-agentic-code]')
            ?.getAttribute('aria-selected') === 'true';
    const prompt = [
        `Integrate the “${title}” example from Flowbite into my project.`,
        url + (anchor ? '#' + encodeURIComponent(anchor) : ''),
        `Use Flowbite v5 with Tailwind CSS v4 and the ${theme} theme (data-theme="${theme}").`,
        `Match the ${dark ? 'dark' : 'light'} preview${
            rtl ? ' with right-to-left layout' : ''
        }. Preserve responsive layout, keyboard access and both color modes.`,
        sdk
            ? 'Use the UI SDK version with agent actions.'
            : 'Use the standard Flowbite example.',
    ];
    // App links stay short. Only an explicit copy includes the original snippets.
    if (!includeSource)
        return [...prompt, 'Read the example at ' + url + 'index.md'].join(
            '\n'
        );
    const source = card.querySelector('[data-clipboard-content-html]');
    for (const type of sdk ? ['agentic'] : ['html', 'javascript']) {
        const code = source
            ?.getAttribute('data-clipboard-content-' + type)
            ?.trim();
        if (!code) continue;
        prompt.push(
            '',
            '```' + (type === 'agentic' ? 'html' : type),
            withThemeLogo(code, theme),
            '```'
        );
    }
    return prompt.join('\n');
}

export function initiateExampleAI() {
    const template = document.getElementById('example-ai-actions');
    if (!template) return;
    const controls = document.querySelectorAll('[data-example-ai]');
    let action = 'claude';
    let open;
    try {
        const saved = localStorage.getItem(preference);
        if (saved === 'copy' || Object.hasOwn(apps, saved)) action = saved;
    } catch {
        /* Storage is optional. */
    }

    function render(control) {
        const option = control.querySelector(`[data-ai-action="${action}"]`);
        control
            .querySelector('[data-ai-primary]')
            .replaceChildren(...option.cloneNode(true).childNodes);
    }

    function remember(value) {
        action = value;
        controls.forEach(render);
        try {
            localStorage.setItem(preference, action);
        } catch {
            /* Use the page preference. */
        }
    }

    function close(restoreFocus = false) {
        if (!open) return;
        const toggle = open.querySelector('[data-ai-toggle]');
        open.querySelector('[role=menu]').hidden = true;
        toggle.setAttribute('aria-expanded', 'false');
        open = null;
        if (restoreFocus) toggle.focus({ preventScroll: true });
    }

    for (const type of ['pointerdown', 'focusin']) {
        document.addEventListener(type, (event) => {
            if (open && !open.contains(event.target)) close();
        });
    }

    controls.forEach((control, index) => {
        control.append(template.content.cloneNode(true));
        const card = control.closest('.code-example');
        const primary = control.querySelector('[data-ai-primary]');
        const toggle = control.querySelector('[data-ai-toggle]');
        const menu = control.querySelector('[role=menu]');
        const items = [...menu.querySelectorAll('[role=menuitem]')];
        const status = control.querySelector('[role=status]');
        let reset;
        menu.id = 'example-ai-menu-' + index;
        toggle.setAttribute('aria-controls', menu.id);
        render(control);

        function show(position) {
            close();
            open = control;
            menu.hidden = false;
            toggle.setAttribute('aria-expanded', 'true');
            if (position != null)
                items.at(position).focus({ preventScroll: true });
        }

        async function run(value) {
            close(true);
            clearTimeout(reset);
            if (value !== 'copy') {
                remember(value);
                window.location.assign(
                    apps[value] + encodeURIComponent(examplePrompt(card, false))
                );
                return;
            }
            try {
                await copyDocsText(examplePrompt(card, true));
                remember(value);
                primary.replaceChildren(
                    control
                        .querySelector('[data-ai-copied]')
                        .content.cloneNode(true)
                );
            } catch {
                primary.textContent = 'Copy failed';
            }
            status.textContent = primary.textContent.trim();
            reset = setTimeout(() => {
                status.textContent = '';
                render(control);
            }, 2400);
        }

        primary.addEventListener('click', () => run(action));
        toggle.addEventListener('click', (event) => {
            if (open === control) close();
            else show(event.detail === 0 ? 0 : null);
        });
        items.forEach((item) =>
            item.addEventListener('click', () => run(item.dataset.aiAction))
        );
        control.addEventListener('keydown', (event) => {
            const { key, target } = event;
            if (key === 'Escape' && open === control) {
                event.preventDefault();
                close(true);
            } else if (key === 'Tab' && open === control) {
                close(true);
            } else if (
                target === toggle &&
                ['ArrowDown', 'ArrowUp'].includes(key)
            ) {
                event.preventDefault();
                show(key === 'ArrowDown' ? 0 : -1);
            } else if (items.includes(target)) {
                const position = items.indexOf(target);
                const next = {
                    ArrowDown: (position + 1) % items.length,
                    ArrowUp: position - 1,
                    Home: 0,
                    End: -1,
                }[key];
                if (typeof next !== 'number') return;
                event.preventDefault();
                items.at(next).focus();
            }
        });
    });
}
