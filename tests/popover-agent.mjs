import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const names = [
    'default',
    'user-profile',
    'company-profile',
    'image',
    'description',
    'progress',
    'password',
    'placement',
    'triggering',
    'offset',
    'animation',
    'no-arrow',
];
const states = (view) =>
    [
        ...view.document.querySelectorAll('flowbite-popover,flowbite-dropdown'),
    ].map((root) => root.api.isOpen());
const act = async (view, action, args, index = 0) => {
    const entries = await view.agent.query({ kind: 'flowbite-popover' });
    assert(entries[index], 'Popover is exposed to the agent');
    const result = await view.agent.act({
        steps: [{ ref: entries[index].ref, action, args }],
    });
    await turn();
    return result;
};

for (const name of names) {
    test(`${name}: opening first, real actions, repeatable playback and restoration`, async () => {
        const view = await loadPreview('popover', name);
        try {
            const roots = [
                ...view.document.querySelectorAll('flowbite-popover'),
            ];
            const entries = await view.agent.query({
                kind: 'flowbite-popover',
            });
            assert.equal(entries.length, roots.length);
            assert.equal(
                new Set(entries.map((entry) => entry.label)).size,
                roots.length
            );
            assert(
                entries.every(
                    (entry) =>
                        entry.actions.includes('setOpen') &&
                        entry.actions.includes('activate')
                )
            );
            const before = states(view);
            const events = roots.map(() => []);
            const actions = [];
            roots.forEach((root, index) => {
                root.addEventListener('openchange', (event) => {
                    if (event.target === root)
                        events[index].push(event.detail.value);
                });
                root.addEventListener('action', (event) =>
                    actions.push(event.detail)
                );
                root.querySelectorAll('flowbite-dropdown').forEach((menu) =>
                    menu.addEventListener('action', (event) =>
                        actions.push(event.detail)
                    )
                );
            });
            for (let replay = 0; replay < 2; replay++) {
                events.forEach((list) => list.splice(0));
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert(
                    events.every(
                        (list) => list[0] === true && list.includes(false)
                    ),
                    JSON.stringify(events)
                );
                assert.deepEqual(states(view), before);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            if (
                [
                    'user-profile',
                    'company-profile',
                    'image',
                    'description',
                    'progress',
                ].includes(name)
            ) {
                assert(actions.length > 0);
                assert(actions.every((event) => event.source === 'agent'));
            }
            if (name === 'company-profile')
                assert(
                    actions.some(
                        (event) => event.value.label === 'Add to favorites'
                    )
                );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
    test(`${name}: abort inside SDK change leaves no stale open state`, async () => {
        const view = await loadPreview('popover', name);
        try {
            const controller = new view.window.AbortController();
            const before = states(view);
            view.document
                .querySelector('flowbite-popover')
                .addEventListener('openchange', () => controller.abort(), {
                    once: true,
                });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert(controller.signal.aborted);
            assert.deepEqual(states(view), before);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('native hover, focus, click, Escape, outside click, and canceled changes', async () => {
    const view = await loadPreview('popover', 'triggering');
    try {
        const [hover, click] =
            view.document.querySelectorAll('flowbite-popover');
        const trigger = hover.querySelector('[data-popover-toggle]');
        trigger.dispatchEvent(new view.window.MouseEvent('mouseenter'));
        assert(hover.api.isOpen());
        trigger.dispatchEvent(
            new view.window.MouseEvent('mouseleave', {
                relatedTarget: view.document.body,
            })
        );
        await turn();
        assert(!hover.api.isOpen());
        trigger.focus();
        assert(hover.api.isOpen());
        trigger.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert(!hover.api.isOpen());
        assert.equal(view.document.activeElement, trigger);
        const button = click.querySelector('[data-popover-toggle]');
        button.click();
        assert(click.api.isOpen());
        button.click();
        assert(!click.api.isOpen());
        const cancel = (event) => event.preventDefault();
        hover.addEventListener('openchange', cancel);
        await act(view, 'setOpen', [true]);
        assert(!hover.api.isOpen());
        hover.removeEventListener('openchange', cancel);
        await act(view, 'setOpen', [true]);
        hover.addEventListener('openchange', cancel);
        view.document.body.click();
        assert(hover.api.isOpen(), 'Outside dismissal can be canceled');
        hover.removeEventListener('openchange', cancel);
        view.document.body.click();
        assert(!hover.api.isOpen());
        trigger.disabled = true;
        await turn();
        const result = await act(view, 'setOpen', [true]);
        assert(!result.ok);
        assert(!hover.api.isOpen());
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('only open, enabled actions can run; action events can cancel native navigation', async () => {
    const view = await loadPreview('popover', 'user-profile');
    try {
        const root = view.document.querySelector('flowbite-popover');
        const button = [...root.querySelectorAll('[data-popover-action]')].find(
            (el) => el.textContent.trim() === 'Follow'
        );
        assert(
            !(await act(view, 'activate', [button.dataset.popoverAction])).ok
        );
        await act(view, 'setOpen', [true]);
        button.disabled = true;
        assert(
            !(await act(view, 'activate', [button.dataset.popoverAction])).ok
        );
        button.disabled = false;
        const received = [];
        root.addEventListener('action', (event) => {
            received.push(event.detail);
            event.preventDefault();
        });
        const link = root.querySelector('a[data-popover-action]');
        const event = new view.window.MouseEvent('click', {
            bubbles: true,
            cancelable: true,
        });
        link.dispatchEvent(event);
        assert(event.defaultPrevented);
        await act(view, 'activate', [button.dataset.popoverAction]);
        assert.equal(received.at(-1).source, 'agent');
        assert.equal(received.at(-1).value.label, 'Follow');
        assert(root.api.isOpen());
    } finally {
        view.close();
    }
});

test('nested company menu closes before the popover on Escape', async () => {
    const view = await loadPreview('popover', 'company-profile');
    try {
        const root = view.document.querySelector('flowbite-popover');
        const menu = root.querySelector('flowbite-dropdown');
        root.api.setOpen(true);
        menu.api.setOpen(true);
        const item = menu.querySelector('a');
        item.focus();
        item.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert(!menu.api.isOpen());
        assert(root.api.isOpen());
        menu.firstElementChild.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert(!root.api.isOpen());
        assert.equal(
            view.document.activeElement,
            root.querySelector('[data-popover-toggle]')
        );
    } finally {
        view.close();
    }
});

test('password requirements expose help text without disclosing or modifying password values', async () => {
    const view = await loadPreview('popover', 'password');
    try {
        const password = view.document.querySelector('input[type="password"]');
        password.value = 'private-test-value';
        password.focus();
        await act(view, 'setOpen', [true]);
        const snapshot = JSON.stringify(await view.agent.snapshot());
        assert(!snapshot.includes('private-test-value'));
        assert(snapshot.includes('Must have at least 6 characters'));
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(password.value, 'private-test-value');
        assert.equal(view.document.activeElement, password);
        assert(view.document.querySelector('flowbite-popover').api.isOpen());
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
