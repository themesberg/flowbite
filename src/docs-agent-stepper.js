import '../assets/agentic/stepper/stepper';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
import { createHighlighter } from './docs-agent-highlight';
import { createFormSimulation } from './docs-agent-forms';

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

export function createStepperSimulation(wrapper) {
    const agent = createAgent();
    const simulateForm = createFormSimulation(wrapper);
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const clear = () => selection.clear();
        signal.addEventListener('abort', clear, { once: true });
        try {
            for (const host of wrapper.querySelectorAll('flowbite-stepper')) {
                const root = host.firstElementChild;
                for (const step of root.children) {
                    if (signal.aborted) break;
                    const entries = await agent.query({
                        kind: 'flowbite-stepper',
                    });
                    if (signal.aborted) break;
                    const entry = entries.find(
                        (item) => elementOf(item.ref) === root
                    );
                    const item = entry?.value.find(
                        (item) => item.value === step.dataset.stepperItem
                    );
                    if (!item) continue;
                    // Keep the outline on the label or icon, outside connectors.
                    const target = root.classList.contains('space-x-4')
                        ? step.firstElementChild
                        : step;
                    selection.select(target, {
                        cursorPlacement:
                            target === step ? 'top-left' : 'bottom-right',
                    });
                    await pause(1000, signal);
                }
            }
        } finally {
            signal.removeEventListener('abort', clear);
            selection.destroy();
        }
        if (!signal.aborted && wrapper.querySelector('flowbite-form'))
            await simulateForm(signal);
    };
}
