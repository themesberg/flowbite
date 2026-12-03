import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';

// Walk each accordion independently, opening a parent before its nested answers.
export function getAccordionSteps(accordion) {
    const items = Array.from(accordion.children).filter((item) =>
        item.matches('ui-accordion-item:not([disabled])')
    );
    if (!items.length) return [];
    const order = [...items.slice(1), items[0]];
    const steps = [];
    const add = (item, action) =>
        steps.push({
            target: item,
            ref: accordion.getAttribute('aria-label'),
            action,
            args: [item.getAttribute('value')],
        });

    order.forEach((item) => {
        add(item, 'open');
        item.querySelectorAll('ui-accordion').forEach((nested) => {
            if (nested.parentElement.closest('ui-accordion') === accordion) {
                steps.push(...getAccordionSteps(nested));
            }
        });
    });
    const openItems = accordion.hasAttribute('multiple') ? order : [items[0]];
    [...openItems].reverse().forEach((item) => add(item, 'close'));
    return steps;
}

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

export function createAccordionSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        const selection = createHighlighter();
        const accordions = Array.from(
            wrapper.querySelectorAll('ui-accordion')
        ).filter(
            (accordion) => !accordion.parentElement.closest('ui-accordion')
        );
        const steps = accordions.flatMap(getAccordionSteps);
        try {
            for (const { target, ...step } of steps) {
                if (signal.aborted) break;
                selection.select(target);
                await pause(300, signal);
                if (signal.aborted) break;
                const result = await agent.act({ steps: [step] }, { signal });
                if (!result.ok && !signal.aborted) {
                    throw new Error(
                        result.error?.message ||
                            'Unable to complete this action.'
                    );
                }
                await pause(1000, signal);
            }
        } finally {
            selection.destroy();
        }
    };
}
