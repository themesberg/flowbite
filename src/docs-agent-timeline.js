import '../assets/agentic/timeline/timeline';
import '@ui-sdk/web/button';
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

export function createTimelineSimulation(wrapper) {
    const agent = createAgent();
    const document = wrapper.ownerDocument;
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const focus = document.activeElement;
        const positions = [
            document.scrollingElement,
            ...wrapper.querySelectorAll('*'),
        ]
            .filter(Boolean)
            .map((el) => ({ el, left: el.scrollLeft, top: el.scrollTop }));
        const ownedFocus = new Set();
        const restore = () => {
            selection.clear();
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (focus?.isConnected && focus !== document.body)
                    focus.focus({ preventScroll: true });
            }
            positions.forEach(({ el, left, top }) => {
                el.scrollLeft = left;
                el.scrollTop = top;
            });
        };
        const highlight = async (target) => {
            if (signal.aborted || !target?.getClientRects().length) return;
            selection.select(target, { cursorPlacement: 'top-left' });
            await pause(750, signal);
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const host of wrapper.querySelectorAll('flowbite-timeline')) {
                if (signal.aborted) break;
                const root = host.firstElementChild;
                const entries = await agent.query({
                    kind: 'flowbite-timeline',
                });
                if (signal.aborted) break;
                const entry = entries.find(
                    (item) => elementOf(item.ref) === root
                );
                if (!entry) throw new Error('The timeline is unavailable.');
                const rows = [
                    ...root.querySelectorAll('[data-timeline-item]'),
                ].filter(
                    (row) =>
                        row.closest('flowbite-timeline') === host &&
                        entry.value.some(
                            (item) => item.value === row.dataset.timelineItem
                        )
                );
                const choices =
                    rows.length > 3 ? [rows[0], rows[1], rows.at(-1)] : rows;
                for (const row of choices) {
                    if (signal.aborted) break;
                    // Select the event body rather than its decorative connector.
                    const body =
                        row.querySelector(
                            ':scope > div.mt-3, :scope > div.p-4'
                        ) || row;
                    await highlight(body);
                    const buttons = [
                        ...row.querySelectorAll('ui-button > button'),
                    ];
                    const controls = buttons.length
                        ? buttons
                        : [...row.querySelectorAll('ui-button > a')].slice(
                              0,
                              1
                          );
                    for (const control of controls) {
                        if (signal.aborted) break;
                        await highlight(control);
                        if (signal.aborted) break;
                        const actions = await agent.query({ kind: 'button' });
                        if (signal.aborted) break;
                        const action = actions.find(
                            (item) => elementOf(item.ref) === control
                        );
                        if (
                            !action ||
                            action.disabled ||
                            !action.actions.includes('press')
                        )
                            continue;
                        ownedFocus.add(control);
                        const result = await agent.act(
                            { steps: [{ ref: action.ref, action: 'press' }] },
                            { signal }
                        );
                        if (!result.ok && !signal.aborted)
                            throw new Error(
                                result.error?.message ||
                                    'Unable to use the timeline action.'
                            );
                        await pause(450, signal);
                    }
                }
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
