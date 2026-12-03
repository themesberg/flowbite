import { createAgent } from '@ui-sdk/web/agent';
import { createHighlighter } from './docs-agent-highlight';
import { initBottomNavigation } from '../assets/agentic/bottom-navigation/navigation';

const press = (label) => ({ label, action: 'press', component: 'button' });
const toggle = (label, pressed = true) => ({
    label,
    action: 'setPressed',
    args: [pressed],
    component: 'toggle',
});
const destinationSteps = ['Wallet', 'Settings', 'Profile', 'Home'].map(press);
const sequences = {
    default: destinationSteps,
    bordered: destinationSteps,
    application: ['Wallet', 'New item', 'Profile', 'Home'].map(press),
    pagination: [
        { label: 'Document pages', action: 'next', target: 'Next page' },
        { label: 'Document pages', action: 'next', target: 'Next page' },
        toggle('Bookmark'),
        {
            label: 'Document pages',
            action: 'previous',
            target: 'Previous page',
        },
    ],
    'button-group': [
        {
            label: 'Feed filter',
            action: 'setValue',
            args: [['new']],
            target: 'New',
        },
        {
            label: 'Feed filter',
            action: 'setValue',
            args: [['following']],
            target: 'Following',
        },
        toggle('Bookmark'),
        press('Search'),
    ],
    card: ['Following', 'Favorites', 'Latest'].map(press),
    meeting: [
        toggle('Mute microphone'),
        toggle('Hide camera'),
        {
            label: 'Meeting options',
            action: 'setOpen',
            args: [true],
            target: 'Show options',
        },
        {
            label: 'Meeting options',
            action: 'press',
            args: ['Show participants'],
            target: 'show-participants',
        },
        toggle('Hide camera', false),
        toggle('Mute microphone', false),
    ],
    video: [
        toggle('Pause video'),
        toggle('Shuffle video'),
        press('Next video'),
        toggle('Pause video', false),
    ],
};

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

function captureState(root) {
    const restorers = [];
    for (const button of root.querySelectorAll('[data-navigation-target]')) {
        const current = button.getAttribute('aria-current');
        restorers.push(() => {
            if (current === null) button.removeAttribute('aria-current');
            else button.setAttribute('aria-current', current);
        });
    }
    for (const group of root.querySelectorAll('ui-toggle-group')) {
        const value = [...group.api.getValue()];
        restorers.push(() => group.api.setValue(value));
    }
    for (const toggle of root.querySelectorAll('ui-toggle')) {
        if (toggle.closest('ui-toggle-group')) continue;
        const pressed = toggle.api.isPressed();
        restorers.push(() => toggle.api.setPressed(pressed));
    }
    for (const pagination of root.querySelectorAll('ui-pagination')) {
        const page = pagination.api.getPage();
        restorers.push(() => pagination.api.setPage(page));
    }
    for (const popup of root.querySelectorAll('ui-menu, ui-tooltip')) {
        const open = popup.api.isOpen();
        restorers.push(() => popup.api.setOpen(open));
    }
    return () => restorers.forEach((restore) => restore());
}

export function createBottomNavigationSimulation(wrapper) {
    const agent = createAgent();
    const roots = Array.from(
        wrapper.querySelectorAll('[data-bottom-navigation]')
    );
    roots.forEach(initBottomNavigation);
    return async (signal) => {
        const selection = createHighlighter();
        let restoreState;
        let inFlight = false;
        const restore = () => {
            selection.clear();
            restoreState?.();
            // Keep the snapshot until an interrupted action settles.
            if (!inFlight) restoreState = undefined;
        };
        signal.addEventListener('abort', restore, { once: true });
        try {
            for (const root of roots) {
                if (signal.aborted) break;
                restoreState = captureState(root);
                selection.select(
                    root.querySelector('[role="navigation"]') || root
                );
                await pause(650, signal);
                for (const step of sequences[root.dataset.bottomNavigation] ||
                    []) {
                    if (signal.aborted) break;
                    const target = Array.from(
                        root.querySelectorAll('button, ui-menu-item')
                    ).find(
                        (item) =>
                            (item.getAttribute('aria-label') ===
                                (step.target || step.label) ||
                                item.getAttribute('value') === step.target) &&
                            item.getClientRects().length
                    );
                    if (!target) continue;
                    selection.select(target);
                    await pause(450, signal);
                    if (signal.aborted) break;
                    const snapshot = await agent.snapshot();
                    if (signal.aborted) break;
                    const entry = snapshot.find(
                        (item) =>
                            item.label === step.label &&
                            (!step.component ||
                                item.component === step.component)
                    );
                    if (!entry || !entry.actions.includes(step.action)) {
                        throw new Error(
                            `The bottom navigation action "${step.action}" is unavailable.`
                        );
                    }
                    inFlight = true;
                    try {
                        const result = await agent.act(
                            {
                                steps: [
                                    {
                                        ref: entry.ref,
                                        action: step.action,
                                        args: step.args || [],
                                    },
                                ],
                            },
                            { signal }
                        );
                        if (!result.ok && !signal.aborted) {
                            throw new Error(
                                result.error?.message ||
                                    'Unable to interact with this bottom navigation.'
                            );
                        }
                    } finally {
                        inFlight = false;
                    }
                    await pause(750, signal);
                }
                restore();
            }
        } finally {
            signal.removeEventListener('abort', restore);
            restore();
            selection.destroy();
        }
    };
}
