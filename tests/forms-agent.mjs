import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/forms.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="forms\/([^"]+)"/)[1],
    markup,
}));
const plain = (value) => JSON.parse(JSON.stringify(value));
const fields = (doc) => [...doc.querySelectorAll('input, textarea, select')];
const values = (doc) =>
    fields(doc).map((el) => ({ value: el.value, checked: el.checked }));

async function fixture(name) {
    const view = await loadPreview('forms', name);
    const root = view.document.querySelector('flowbite-form');
    const snapshot = async () =>
        (await view.agent.snapshot()).find(
            (item) => item.component === 'flowbite-form'
        );
    const act = async (action, args) => {
        const entry = await snapshot();
        assert.ok(entry, JSON.stringify(await view.agent.snapshot()));
        return view.agent.act({ steps: [{ ref: entry.ref, action, args }] });
    };
    return { ...view, root, snapshot, act };
}

for (const { name, markup } of examples) {
    test(`${name}: preserves native styles, exposes labeled fields, and restores after simulation`, async () => {
        const view = await fixture(name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...doc.querySelectorAll(
                        'form,fieldset,label,input,textarea,select,option,button'
                    ),
                ].map((el) => ({
                    tag: el.localName,
                    type: el.getAttribute('type'),
                    classes: el.className
                        .split(/\s+/)
                        .filter(Boolean)
                        .sort()
                        .join(' '),
                    placeholder: el.getAttribute('placeholder'),
                }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            const original = values(view.document);
            const entry = await view.snapshot();
            assert.ok(entry, JSON.stringify(await view.agent.snapshot()));
            assert.equal(
                entry.items.length,
                view.document.querySelectorAll('input,textarea,select,button')
                    .length
            );
            assert.equal(
                new Set(entry.items.map((item) => item.value)).size,
                entry.items.length
            );
            for (const item of entry.items) assert.ok(item.label, item.id);
            // Peer selectors still have the input and label/track as siblings.
            view.document.querySelectorAll('input.peer').forEach((input) => {
                assert.ok(input.nextElementSibling.matches('label,div'));
            });
            const changes = [];
            view.root.addEventListener('valuechange', (event) =>
                changes.push(event.detail)
            );
            let submissions = 0;
            view.document.addEventListener('submit', (event) => {
                submissions++;
                assert.equal(event.target.checkValidity(), true);
                assert.ok(
                    [...new view.window.FormData(event.target)].length > 0
                );
            });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            if (['disabled-inputs', 'file-upload'].includes(name))
                assert.equal(changes.length, 0);
            else assert.ok(changes.length > 0, name);
            assert.ok(changes.every((event) => event.source === 'agent'));
            assert.equal(
                submissions,
                ['default', 'floating-labels', 'shadow-inputs'].includes(name)
                    ? 1
                    : 0
            );
            assert.deepEqual(values(view.document), original);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('native validity blocks empty submission; agent changes populate FormData without exposing passwords', async () => {
    const view = await fixture('default');
    try {
        const [email, password, checkbox] = fields(view.document);
        const button = view.document.querySelector('button');
        let submissions = 0;
        view.document.addEventListener('submit', () => submissions++);
        await view.act('press', [button.textContent.trim()]);
        assert.equal(submissions, 0);
        await view.act('setValue', [email.id, 'person@example.com']);
        await view.act('setValue', [password.id, 'private-test-password']);
        await view.act('setChecked', [checkbox.id, true]);
        const entry = await view.snapshot();
        assert.ok(!JSON.stringify(entry).includes('private-test-password'));
        assert.equal(entry.value[password.id].filled, true);
        assert.equal(
            new view.window.FormData(email.form).get(password.name),
            'private-test-password'
        );
        await view.act('press', [button.textContent.trim()]);
        assert.equal(submissions, 1);
        view.root.addEventListener('action', (event) => event.preventDefault());
        await view.act('press', [button.textContent.trim()]);
        assert.equal(submissions, 1);
        email.form.reset();
        await turn();
        assert.equal(email.value, '');
        assert.equal(checkbox.checked, false);
        assert.equal((await view.snapshot()).value[password.id].filled, false);
    } finally {
        view.close();
    }
});

test('value changes are cancelable for agents and native input; label clicks keep working', async () => {
    const view = await fixture('default');
    try {
        const [email, , checkbox] = fields(view.document);
        const cancel = (event) => event.preventDefault();
        view.root.addEventListener('valuechange', cancel);
        await view.act('setValue', [email.id, 'blocked@example.com']);
        assert.equal(email.value, '');
        email.value = 'also-blocked@example.com';
        email.dispatchEvent(new view.window.Event('input', { bubbles: true }));
        assert.equal(email.value, '');
        checkbox.click();
        assert.equal(checkbox.checked, false);
        view.root.removeEventListener('valuechange', cancel);
        checkbox.closest('label').click();
        assert.equal(checkbox.checked, true);
        assert.equal(
            (await view.snapshot()).value[checkbox.id].currentValue,
            true
        );
    } finally {
        view.close();
    }
});

test('disabled and read-only inputs cannot be changed', async () => {
    const view = await fixture('disabled-inputs');
    try {
        for (const input of fields(view.document)) {
            const original = input.value;
            assert.equal(
                (await view.act('setValue', [input.id, 'changed'])).ok,
                false
            );
            assert.equal(input.value, original);
        }
        const input = fields(view.document)[1];
        input.disabled = false;
        assert.equal(
            (await view.act('setValue', [input.id, 'changed'])).ok,
            false
        );
        assert.equal((await view.snapshot()).value[input.id].readOnly, true);
    } finally {
        view.close();
    }
});

test('select accepts only enabled options and preserves native change events', async () => {
    const view = await fixture('select');
    try {
        const select = view.document.querySelector('select');
        const changes = [];
        select.addEventListener('change', () => changes.push(select.value));
        assert.equal((await view.act('setValue', [select.id, 'CA'])).ok, true);
        assert.equal(select.value, 'CA');
        assert.deepEqual(changes, ['CA']);
        assert.equal(
            (await view.act('setValue', [select.id, 'invalid'])).ok,
            false
        );
        select.querySelector('[value="FR"]').disabled = true;
        assert.equal((await view.act('setValue', [select.id, 'FR'])).ok, false);
        assert.equal(select.value, 'CA');
    } finally {
        view.close();
    }
});

test('radio groups retain exclusive selection and can cancel native changes', async () => {
    const view = await fixture('radio');
    try {
        const radios = fields(view.document);
        await view.act('setChecked', [radios[1].id, true]);
        assert.deepEqual(
            radios.map((radio) => radio.checked),
            [false, true, false, false, false]
        );
        view.root.addEventListener('valuechange', (event) =>
            event.preventDefault()
        );
        radios[2].click();
        assert.deepEqual(
            radios.map((radio) => radio.checked),
            [false, true, false, false, false]
        );
        assert.equal(
            (await view.act('setChecked', [radios[4].id, true])).ok,
            false
        );
    } finally {
        view.close();
    }
});

test('file selection stays native; snapshots read metadata and preview preserves selected files', async () => {
    const view = await fixture('file-upload');
    try {
        const input = view.document.querySelector('input');
        const file = new view.window.File(['hello'], 'notes.txt', {
            type: 'text/plain',
        });
        Object.defineProperty(input, 'files', {
            configurable: true,
            value: [file],
        });
        input.dispatchEvent(new view.window.Event('change', { bubbles: true }));
        assert.deepEqual(
            plain((await view.snapshot()).value[input.id].currentValue),
            [{ name: 'notes.txt', size: 5, type: 'text/plain' }]
        );
        assert.equal(
            (await view.act('setValue', [input.id, '/tmp/example.txt'])).ok,
            false
        );
        assert.equal((await view.act('press', [input.id])).ok, false);
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(input.files[0], file);
    } finally {
        view.close();
    }
});

test('stopping a preview restores a draft and prevents subsequent changes and submission', async () => {
    const view = await fixture('floating-labels');
    try {
        const email = view.document.querySelector('input');
        email.value = 'draft@example.com';
        view.root.api.sync();
        const original = values(view.document);
        const controller = new view.window.AbortController();
        let changes = 0;
        view.document.addEventListener('input', () => {
            changes++;
            controller.abort();
        });
        let submissions = 0;
        view.document.addEventListener('submit', () => submissions++);
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(changes, 1);
        assert.equal(submissions, 0);
        assert.deepEqual(values(view.document), original);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
