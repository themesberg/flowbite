import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const names = [
    'default',
    'square',
    'text-inside',
    'text-outside',
    'dropdown',
    'alternative',
    'top-right',
    'bottom-right',
    'bottom-left',
    'top-left',
    'vertical',
    'horizontal',
    'hover',
    'click',
];
const roots = (view) => [
    ...view.document.querySelectorAll('flowbite-speed-dial'),
];
const states = (view) =>
    roots(view).map((root) => JSON.stringify(root.api.getState()));
const act = async (view, action, args, index = 0) => {
    const entries = await view.agent.query({ kind: 'flowbite-speed-dial' });
    const result = await view.agent.act({
        steps: [{ ref: entries[index].ref, action, args }],
    });
    await turn();
    return result;
};

for (const name of names) {
    test(`${name}: opens first, exposes commands, activates them, and restores on replay`, async () => {
        const view = await loadPreview('speed-dial', name);
        try {
            const all = roots(view);
            const entries = await view.agent.query({
                kind: 'flowbite-speed-dial',
            });
            assert.equal(entries.length, all.length);
            assert.equal(
                new Set(entries.map((entry) => entry.label)).size,
                all.length
            );
            assert.equal(
                all.length,
                [
                    'text-inside',
                    'text-outside',
                    'dropdown',
                    'alternative',
                ].includes(name)
                    ? 2
                    : 1
            );
            assert(
                entries.every(
                    (entry) =>
                        entry.actions.includes('setOpen') &&
                        entry.actions.includes('activate')
                )
            );
            assert(
                entries.every(
                    (entry) =>
                        !entry.open &&
                        entry.value.items.every((item) => !item.available)
                )
            );
            assert.equal(
                view.document.querySelector(
                    '[data-dial-init],[data-dial-toggle],[data-tooltip-target]'
                ),
                null,
                'No duplicate automatic binding'
            );
            const original = states(view);
            const openings = all.map(() => []);
            const actions = [];
            all.forEach((root, index) => {
                root.addEventListener('openchange', (event) =>
                    openings[index].push(event.detail.value)
                );
                root.addEventListener('action', (event) => {
                    assert.equal(root.api.isOpen(), true);
                    actions.push(event.detail);
                });
            });
            for (let replay = 0; replay < 2; replay++) {
                openings.forEach((events) => events.splice(0));
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert(
                    openings.every(
                        (events) => events[0] === true && events.includes(false)
                    ),
                    JSON.stringify(openings)
                );
                assert.deepEqual(states(view), original);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.equal(actions.length, all.length * 3 * 2);
            assert(actions.every((event) => event.source === 'agent'));
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('closed, disabled, hidden, and duplicate action values are refused; cancellation reaches native handlers', async () => {
    const view = await loadPreview('speed-dial', 'default');
    try {
        const [host] = roots(view);
        const button = host.querySelector('[data-speed-dial-action="share"]');
        assert.equal((await act(view, 'activate', ['share'])).ok, false);
        assert.equal((await act(view, 'setOpen', [true])).ok, true);
        let entry = (
            await view.agent.query({ kind: 'flowbite-speed-dial' })
        )[0];
        assert.equal(entry.open, true);
        assert.equal(
            entry.value.items.filter((item) => item.available).length,
            4
        );
        button.disabled = true;
        await turn();
        assert.equal((await act(view, 'activate', ['share'])).ok, false);
        button.disabled = false;
        button.hidden = true;
        await turn();
        assert.equal((await act(view, 'activate', ['share'])).ok, false);
        button.hidden = false;
        const duplicate = button.cloneNode(true);
        button.after(duplicate);
        await turn();
        assert.equal((await act(view, 'activate', ['share'])).ok, false);
        duplicate.remove();
        let clicks = 0;
        button.addEventListener('click', () => clicks++);
        host.addEventListener('action', (event) => event.preventDefault(), {
            once: true,
        });
        await act(view, 'activate', ['share']);
        assert.equal(clicks, 0);
        await act(view, 'activate', ['share']);
        assert.equal(clicks, 1);
        host.addEventListener('openchange', (event) => event.preventDefault(), {
            once: true,
        });
        await act(view, 'setOpen', [false]);
        assert.equal(host.api.isOpen(), true);
        await act(view, 'setOpen', [false]);
        host.querySelector('[data-speed-dial-toggle]').disabled = true;
        await turn();
        assert.equal((await act(view, 'setOpen', [true])).ok, false);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('native hover and click, keyboard navigation, Escape, outside press, and tooltips work', async () => {
    for (const name of ['hover', 'click']) {
        const view = await loadPreview('speed-dial', name);
        try {
            const [host] = roots(view);
            const root = host.firstElementChild;
            const trigger = root.querySelector('[data-speed-dial-toggle]');
            const buttons = [
                ...root.querySelectorAll('[data-speed-dial-action]'),
            ];
            root.dispatchEvent(new view.window.MouseEvent('mouseenter'));
            assert.equal(host.api.isOpen(), name === 'hover');
            if (name === 'hover') {
                root.dispatchEvent(new view.window.MouseEvent('mouseleave'));
                await turn();
                assert.equal(host.api.isOpen(), false);
            }
            trigger.click();
            assert.equal(host.api.isOpen(), true);
            if (name === 'click') {
                trigger.click();
                assert.equal(host.api.isOpen(), false);
                trigger.click();
            }
            buttons[0].disabled = true;
            trigger.dispatchEvent(
                new view.window.KeyboardEvent('keydown', {
                    key: 'Home',
                    bubbles: true,
                })
            );
            assert.equal(view.document.activeElement, buttons[1]);
            assert.equal(host.api.getState().tooltip, 'print');
            buttons[1].dispatchEvent(
                new view.window.KeyboardEvent('keydown', {
                    key: 'End',
                    bubbles: true,
                })
            );
            assert.equal(view.document.activeElement, buttons.at(-1));
            buttons
                .at(-1)
                .dispatchEvent(
                    new view.window.KeyboardEvent('keydown', {
                        key: 'Escape',
                        bubbles: true,
                    })
                );
            assert.equal(host.api.isOpen(), false);
            assert.equal(host.api.getState().tooltip, undefined);
            assert.equal(view.document.activeElement, trigger);
            trigger.click();
            view.document.body.dispatchEvent(
                new view.window.Event('pointerdown', { bubbles: true })
            );
            assert.equal(host.api.isOpen(), false);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    }
});

test('aborting inside an open change restores both menus, focus, and tooltips', async () => {
    const view = await loadPreview('speed-dial', 'text-inside');
    try {
        const original = states(view);
        const controller = new view.window.AbortController();
        roots(view)[0].addEventListener(
            'openchange',
            () => controller.abort(),
            { once: true }
        );
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(controller.signal.aborted, true);
        assert.deepEqual(states(view), original);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('removing and reconnecting a dial cleans up Flowbite instances and listeners', async () => {
    const view = await loadPreview('speed-dial', 'default');
    try {
        const [host] = roots(view);
        const parent = host.parentElement;
        await act(view, 'setOpen', [true]);
        await act(view, 'activate', ['share']);
        host.remove();
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-speed-dial' })).filter(
                (entry) => !entry.offPage
            ).length,
            0
        );
        assert.equal(
            Object.keys(view.window.FlowbiteInstances.getInstances('Dial'))
                .length,
            0
        );
        assert.equal(
            Object.keys(view.window.FlowbiteInstances.getInstances('Tooltip'))
                .length,
            0
        );
        parent.append(host);
        await turn();
        assert.equal((await act(view, 'setOpen', [true])).ok, true);
        let actions = 0;
        host.addEventListener('action', () => actions++);
        await act(view, 'activate', ['share']);
        assert.equal(actions, 1);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
