import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/stepper.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="stepper\/([^"]+)"/)[1],
    markup,
}));
const plain = (value) => JSON.parse(JSON.stringify(value));
const snapshot = async (view) =>
    (await view.agent.query({ kind: 'flowbite-stepper' }))[0];
const states = {
    default: ['completed', 'current', 'pending'],
    progress: ['completed', 'current', 'pending'],
    detailed: ['completed', 'current', 'pending'],
    vertical: ['completed', 'completed', 'current', 'pending', 'pending'],
    breadcrumb: ['current', 'pending', 'pending'],
    timeline: ['completed', 'current', 'pending', 'pending'],
    form: ['completed', 'current', 'pending'],
};

for (const { name, markup } of examples) {
    test(`${name}: preserves native markup, reads step states, and restores after simulation`, async () => {
        const view = await loadPreview('stepper', name);
        const vanilla = new JSDOM(markup);
        try {
            const structure = (doc) => {
                const root = doc.getElementById('exampleWrapper') || doc.body;
                return [...root.querySelectorAll('*')]
                    .filter((el) => !el.localName.startsWith('flowbite-'))
                    .map((el) => ({
                        tag: el.localName,
                        class: el.getAttribute('class'),
                        path: el.getAttribute('d'),
                        type: el.getAttribute('type'),
                        required: el.hasAttribute('required'),
                        text: el.textContent.replace(/\s+/g, ' ').trim(),
                        parent: el.parentElement.localName.startsWith(
                            'flowbite-'
                        )
                            ? 'root'
                            : el.parentElement === root
                            ? 'root'
                            : el.parentElement.localName,
                    }));
            };
            assert.deepEqual(
                structure(view.document),
                structure(vanilla.window.document)
            );
            assert.ok(
                [...view.document.querySelector('ol').children].every(
                    (item) => item.localName === 'li'
                )
            );
            const initial = await snapshot(view);
            assert.ok(initial.label);
            assert.deepEqual(
                Array.from(initial.value, (item) => item.status),
                states[name]
            );
            assert.equal(initial.items.length, states[name].length);
            assert.equal(
                new Set(initial.items.map((item) => item.value)).size,
                states[name].length
            );
            assert.ok(initial.value.every((item) => item.label && item.value));
            if (['detailed', 'timeline'].includes(name))
                assert.ok(
                    initial.value.every(
                        (item) => item.description === 'Step details here'
                    )
                );
            assert.deepEqual(Array.from(initial.actions), []);
            const denied = await view.agent.act({
                steps: [{ ref: initial.ref, action: 'press' }],
            });
            assert.equal(denied.ok, false);

            const events = [];
            let submitted;
            const form = view.document.querySelector('form');
            form?.addEventListener('submit', () => {
                submitted = Object.fromEntries(new view.window.FormData(form));
                assert.equal(form.checkValidity(), true);
            });
            const host = view.document.querySelector('flowbite-form');
            for (const type of ['valuechange', 'action']) {
                host?.addEventListener(type, (event) => {
                    assert.equal(event.detail.source, 'agent');
                    events.push(type);
                });
            }
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.deepEqual(
                plain((await snapshot(view)).value),
                plain(initial.value)
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            if (name === 'form') {
                assert.deepEqual(events, [
                    'valuechange',
                    'valuechange',
                    'valuechange',
                    'action',
                ]);
                assert.deepEqual(submitted, {
                    email: 'alex@example.com',
                    password: 'FlowbitePreview123!',
                    terms: '',
                });
                assert.equal(
                    view.document.getElementById('stepper-email').value,
                    ''
                );
                assert.equal(
                    view.document.getElementById('stepper-password').value,
                    ''
                );
                assert.equal(
                    view.document.getElementById('stepper-terms').checked,
                    false
                );
            } else assert.deepEqual(events, []);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('snapshots follow route progress, descriptions, list order, and removed steps', async () => {
    const view = await loadPreview('stepper', 'detailed');
    try {
        const list = view.document.querySelector('ol');
        const [first, second, third] = list.children;
        second.removeAttribute('aria-current');
        second.dataset.stepperState = 'completed';
        third.setAttribute('aria-current', 'step');
        third.setAttribute('aria-label', 'Billing address');
        third.querySelector('[data-stepper-description]').textContent =
            'Choose a billing address';
        await turn();
        let entry = await snapshot(view);
        assert.deepEqual(
            Array.from(entry.value, (item) => item.status),
            ['completed', 'completed', 'current']
        );
        assert.equal(entry.value[2].label, 'Billing address');
        assert.equal(entry.value[2].description, 'Choose a billing address');
        // Only direct step items belong to this list.
        const nested = view.document.createElement('ol');
        nested.innerHTML = '<li data-stepper-item="nested">Nested content</li>';
        third.append(nested);
        first.hidden = true;
        list.prepend(third);
        await turn();
        entry = await snapshot(view);
        assert.deepEqual(
            Array.from(entry.value, (item) => item.value),
            ['payment-info', 'company-info']
        );
        first.hidden = false;
        third.removeAttribute('aria-label');
        third.querySelector('[data-stepper-label]').textContent = 'Billing';
        second.remove();
        await turn();
        entry = await snapshot(view);
        assert.equal(entry.value[0].label, 'Billing');
        assert.equal(entry.value.length, 2);
    } finally {
        view.close();
    }
});

test('form uses native validation, hides passwords, and supports cancelable agent actions', async () => {
    const view = await loadPreview('stepper', 'form');
    try {
        const form = view.document.querySelector('form');
        const host = view.document.querySelector('flowbite-form');
        const [entry] = await view.agent.query({
            kind: 'flowbite-form',
            text: 'Account details',
        });
        let submits = 0;
        form.addEventListener('submit', () => submits++);
        const act = async (action, args) => {
            const result = await view.agent.act({
                steps: [{ ref: entry.ref, action, args }],
            });
            assert.equal(result.ok, true, JSON.stringify(result));
        };
        await act('press', ['Next Step: Payment Info']);
        assert.equal(submits, 0);
        await act('setValue', ['stepper-email', 'reader@example.com']);
        await act('setValue', ['stepper-password', 'secret-test-password']);
        await act('setChecked', ['stepper-terms', true]);
        const [filled] = await view.agent.query({ kind: 'flowbite-form' });
        assert.equal(filled.value['stepper-password'].filled, true);
        assert.equal(
            JSON.stringify(filled).includes('secret-test-password'),
            false
        );
        const cancel = (event) => event.preventDefault();
        host.addEventListener('action', cancel);
        await act('press', ['Next Step: Payment Info']);
        assert.equal(submits, 0);
        host.removeEventListener('action', cancel);
        await act('press', ['Next Step: Payment Info']);
        assert.equal(submits, 1);
        assert.deepEqual(
            Array.from((await snapshot(view)).value, (item) => item.status),
            states.form
        );
    } finally {
        view.close();
    }
});

test('stopping in a form action restores existing values and focus, and allows replay', async () => {
    const view = await loadPreview('stepper', 'form');
    try {
        const host = view.document.querySelector('flowbite-form');
        const email = view.document.getElementById('stepper-email');
        const password = view.document.getElementById('stepper-password');
        const terms = view.document.getElementById('stepper-terms');
        email.value = 'before@example.com';
        password.value = 'previous-password';
        terms.checked = true;
        host.api.sync();
        email.focus();
        const controller = new view.window.AbortController();
        const stop = () => controller.abort();
        host.addEventListener('valuechange', stop, { once: true });
        await view.window.simulateAgent(controller.signal);
        assert.equal(controller.signal.aborted, true);
        assert.equal(email.value, 'before@example.com');
        assert.equal(password.value, 'previous-password');
        assert.equal(terms.checked, true);
        assert.equal(view.document.activeElement, email);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(email.value, 'before@example.com');
        assert.equal(password.value, 'previous-password');
        assert.equal(terms.checked, true);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
