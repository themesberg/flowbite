import '../assets/agentic/typography/typography';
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

export function createTypographySimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const top = wrapper.scrollTop,
            left = wrapper.scrollLeft;
        const restore = () => {
            selection.clear();
            wrapper.scrollTop = top;
            wrapper.scrollLeft = left;
        };
        const highlight = async (target) => {
            if (signal.aborted) return;
            const bounds = wrapper.getBoundingClientRect(),
                rect = target.getBoundingClientRect();
            if (rect.bottom > bounds.bottom)
                wrapper.scrollTop += rect.bottom - bounds.bottom + 8;
            if (rect.top < bounds.top)
                wrapper.scrollTop += rect.top - bounds.top - 8;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(700, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const host of wrapper.querySelectorAll(
                'flowbite-typography'
            )) {
                const article = host.firstElementChild;
                const entry = (
                    await agent.query({ kind: 'flowbite-typography' })
                ).find((item) => elementOf(item.ref) === article);
                if (signal.aborted) break;
                if (!entry) throw new Error('The article is unavailable.');
                for (const block of [
                    ...article.querySelectorAll('[data-typography-block]'),
                ].slice(0, 3))
                    await highlight(block);
                const link = entry.value.links.find((item) => !item.disabled);
                if (link) {
                    const target = [
                        ...article.querySelectorAll('[data-typography-link]'),
                    ].find(
                        (item) => item.dataset.typographyLink === link.value
                    );
                    await highlight(target);
                    if (signal.aborted) break;
                    const result = await agent.act(
                        {
                            steps: [
                                {
                                    ref: entry.ref,
                                    action: 'activate',
                                    args: [link.value],
                                },
                            ],
                        },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message ||
                                'Unable to follow the article link.'
                        );
                    await pause(400, signal);
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
