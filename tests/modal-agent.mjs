import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const names = [
    'default',
    'static',
    'popup',
    'authentication',
    'crud',
    'radio',
    'timeline',
    'progress',
    'wallet',
    'sizes',
    'placement',
];
const act = async (view, root, action, args) => {
    const entry = (await view.agent.query({ kind: 'flowbite-modal' })).find(
        (item) => item.label === root.getAttribute('aria-label')
    );
    return view.agent.act({ steps: [{ ref: entry.ref, action, args }] });
};
for (const name of names) {
    test(`${name}: simulation opens every modal first, performs real SDK actions, and restores fields and dialogs`, async () => {
        const view = await loadPreview('modal', name);
        try {
            const roots = [...view.document.querySelectorAll('flowbite-modal')];
            assert.equal(
                roots.length,
                ['sizes', 'placement'].includes(name) ? 4 : 1
            );
            const events = roots.map(() => []),
                fields = [];
            let submissions = 0;
            view.document.addEventListener('submit', () => submissions++);
            roots.forEach((root, i) => {
                assert.equal(root.api.isOpen(), false);
                assert.equal(
                    root.querySelector(
                        '[data-modal-target], [data-modal-hide], [data-modal-toggle]'
                    ),
                    null
                );
                for (const type of ['openchange', 'action'])
                    root.addEventListener(type, (event) => {
                        if (event.detail.source === 'agent')
                            events[i].push([type, event.detail.value]);
                    });
            });
            for (const form of view.document.querySelectorAll('flowbite-form'))
                form.addEventListener('valuechange', (event) => {
                    if (event.detail.source === 'agent')
                        fields.push([event.detail.value.id, event.detail.value.value]);
                });
            const initial = [
                ...view.document.querySelectorAll('input,textarea,select'),
            ].map((el) => [el.value, el.checked]);
            for (let replay = 0; replay < 2; replay++) {
                events.forEach((events) => (events.length = 0));
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                roots.forEach((root, i) => {
                    assert.deepEqual(events[i][0], ['openchange', true]);
                    assert.deepEqual(events[i].at(-1), ['openchange', false]);
                    assert.equal(root.api.isOpen(), false);
                });
                assert.deepEqual(
                    [
                        ...view.document.querySelectorAll(
                            'input,textarea,select'
                        ),
                    ].map((el) => [el.value, el.checked]),
                    initial
                );
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
                assert.equal(
                    view.document.body.classList.contains('overflow-hidden'),
                    false
                );
            }
            if (name === 'authentication')
                assert.ok(
                    fields.some(
                        ([id, value]) =>
                            id === 'checkbox-remember' && value === true
                    )
                );
            if (name === 'crud')
                assert.ok(
                    fields.some(
                        ([id, value]) => id === 'category' && value === 'PC'
                    )
                );
            if (name === 'radio')
                assert.ok(
                    fields.some(
                        ([id, value]) => id === 'job-2' && value === true
                    )
                );
            if (name === 'popup')
                assert.ok(
                    events[0].some(
                        ([type, value]) =>
                            type === 'action' && value.value === 'no-cancel'
                    )
                );
            assert.equal(submissions, 0);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('dynamic backdrop dismisses, static backdrop stays open, and both support Escape with focus return', async () => {
    for (const name of ['default', 'static']) {
        const view = await loadPreview('modal', name);
        try {
            const root = view.document.querySelector('flowbite-modal');
            const trigger = root.firstElementChild,
                panel = root.querySelector(
                    'flowbite-modal-content'
                ).firstElementChild;
            trigger.focus();
            trigger.click();
            assert.equal(root.api.isOpen(), true);
            assert.equal(view.document.activeElement, panel);
            panel.click();
            assert.equal(root.api.isOpen(), name === 'static');
            if (name === 'default') {
                assert.equal(view.document.activeElement, trigger);
                trigger.click();
            }
            panel.dispatchEvent(
                new view.window.KeyboardEvent('keydown', {
                    key: 'Escape',
                    bubbles: true,
                })
            );
            assert.equal(root.api.isOpen(), false);
            assert.equal(view.document.activeElement, trigger);
            root.remove();
            await turn();
            assert.equal(
                Object.keys(view.window.FlowbiteInstances.getInstances('Modal'))
                    .length,
                0
            );
        } finally {
            view.close();
        }
    }
});

test('focus cycles inside an open modal; canceled and disabled actions cannot close it', async () => {
    const view = await loadPreview('modal', 'default');
    try {
        const root = view.document.querySelector('flowbite-modal');
        await act(view, root, 'setOpen', [true]);
        const panel = root.querySelector(
            'flowbite-modal-content'
        ).firstElementChild;
        const buttons = [...panel.querySelectorAll('button')];
        buttons.at(-1).focus();
        buttons
            .at(-1)
            .dispatchEvent(
                new view.window.KeyboardEvent('keydown', {
                    key: 'Tab',
                    bubbles: true,
                    cancelable: true,
                })
            );
        assert.equal(view.document.activeElement, buttons[0]);
        buttons[0].dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Tab',
                shiftKey: true,
                bubbles: true,
                cancelable: true,
            })
        );
        assert.equal(view.document.activeElement, buttons.at(-1));
        const cancel = (event) => event.preventDefault();
        root.addEventListener('action', cancel);
        await act(view, root, 'activate', ['decline']);
        assert.equal(root.api.isOpen(), true);
        root.removeEventListener('action', cancel);
        const decline = panel.querySelector('[data-modal-action="decline"]');
        decline.disabled = true;
        assert.equal(
            (await act(view, root, 'activate', ['decline'])).ok,
            false
        );
        decline.disabled = false;
        root.addEventListener('openchange', cancel);
        await act(view, root, 'setOpen', [false]);
        assert.equal(root.api.isOpen(), true);
        root.removeEventListener('openchange', cancel);
        await act(view, root, 'activate', ['decline']);
        assert.equal(root.api.isOpen(), false);
        assert.equal(
            (await act(view, root, 'activate', ['decline'])).ok,
            false
        );
    } finally {
        view.close();
    }
});

test('stopping within an open or field-change event restores existing values, focus, and scroll', async () => {
    for (const cancelAt of ['openchange', 'valuechange']) {
        const view = await loadPreview('modal', 'authentication');
        try {
            const root = view.document.querySelector('flowbite-modal');
            const form = root.querySelector('flowbite-form');
            const email = form.querySelector('input[type="email"]');
            email.value = 'saved@example.com';
            form.api.sync();
            const initial = view.document.createElement('input');
            view.document.body.append(initial);
            initial.focus();
            const controller = new view.window.AbortController();
            (cancelAt === 'openchange' ? root : form).addEventListener(
                cancelAt,
                (event) => {
                    if (event.detail.source === 'agent') controller.abort();
                }
            );
            await view.window.simulateAgent(controller.signal);
            assert.equal(controller.signal.aborted, true);
            assert.equal(root.api.isOpen(), false);
            assert.equal(email.value, 'saved@example.com');
            assert.equal(view.document.activeElement, initial);
            form.api.setValue('password', 'private-test-value');
            const snapshot = await view.agent.snapshot();
            assert.ok(!JSON.stringify(snapshot).includes('private-test-value'));
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    }
});
