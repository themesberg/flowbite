import '../assets/agentic/indicators/indicator';
import '@ui-sdk/web/button';
import { createAgent } from '@ui-sdk/web/agent';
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

export function createIndicatorSimulation(wrapper) {
    const document = wrapper.ownerDocument;
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const active = document.activeElement;
        const ownedFocus = new Set();
        const restore = () => {
            selection.clear();
            if (ownedFocus.has(document.activeElement)) {
                document.activeElement.blur();
                if (active?.isConnected && active !== document.body)
                    active.focus({ preventScroll: true });
            }
        };
        const select = (target) =>
            selection.select(target, { cursorPlacement: 'bottom-right' });
        signal.addEventListener('abort', restore, { once: true });
        try {
            const indicators = [
                ...wrapper.querySelectorAll('flowbite-indicator'),
            ];
            // Tour representative colors/positions; read completed and pending
            // steps from each stepper without changing their application state.
            const steppers = [...wrapper.querySelectorAll('ol')];
            const choices = steppers.length
                ? steppers.flatMap((list) => {
                      const steps = [
                          ...list.querySelectorAll('flowbite-indicator'),
                      ];
                      return [steps[0], steps.at(-1)];
                  })
                : indicators.length > 4
                ? [
                      indicators[0],
                      indicators[Math.floor(indicators.length / 2)],
                      indicators.at(-1),
                  ]
                : indicators;
            for (const indicator of choices) {
                if (signal.aborted) break;
                const snapshot = await agent.snapshot();
                if (signal.aborted) break;
                const entry = snapshot.find(
                    (item) =>
                        item.component === 'flowbite-indicator' &&
                        item.label ===
                            indicator.firstElementChild.getAttribute(
                                'aria-label'
                            )
                );
                if (!entry) throw new Error('The indicator is unavailable.');
                select(indicator.firstElementChild);
                await pause(1000, signal);
            }
            for (const button of wrapper.querySelectorAll(
                'ui-button > button'
            )) {
                if (signal.aborted) break;
                select(button);
                await pause(650, signal);
                if (signal.aborted) break;
                const entry = (await agent.snapshot()).find(
                    (item) =>
                        item.component === 'button' &&
                        item.label === button.getAttribute('aria-label')
                );
                if (signal.aborted) break;
                if (!entry)
                    throw new Error('The indicator button is unavailable.');
                ownedFocus.add(button);
                const result = await agent.act(
                    { steps: [{ ref: entry.ref, action: 'press' }] },
                    { signal }
                );
                if (!result.ok && !signal.aborted)
                    throw new Error(
                        result.error?.message ||
                            'Unable to press the indicator button.'
                    );
                await pause(700, signal);
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
