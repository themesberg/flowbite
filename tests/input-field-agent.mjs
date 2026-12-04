import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/forms/input-field.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="input-field\/([^"]+)"/)[1],
    markup,
}));
const values = (doc) =>
    [...doc.querySelectorAll('input')].map((el) => ({
        value: el.value,
        checked: el.checked,
    }));
async function fixture(name) {
    const view = await loadPreview('input-field', name);
    const root = view.document.querySelector('flowbite-form');
    const snapshot = async () =>
        (await view.agent.snapshot()).find(
            (item) => item.component === 'flowbite-form' && !item.offPage
        );
    const act = async (action, args) =>
        view.agent.act({
            steps: [{ ref: (await snapshot()).ref, action, args }],
        });
    return { ...view, root, snapshot, act };
}

for (const { name, markup } of examples) {
    test(`${name}: native styles, labeled fields, agent actions, validation, and restoration`, async () => {
        const view = await fixture(name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [...doc.querySelectorAll('form,label,input,button')].map(
                    (el) => ({
                        tag: el.localName,
                        type: el.getAttribute('type'),
                        classes: el.className
                            .split(/\s+/)
                            .filter(Boolean)
                            .sort()
                            .join(' '),
                        placeholder: el.getAttribute('placeholder'),
                    })
                );
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            const original = values(view.document);
            const entry = await view.snapshot();
            const inputs = [...view.document.querySelectorAll('input')];
            const items = Object.values(entry.value);
            assert.equal(
                items.length,
                view.document.querySelectorAll('input,button').length
            );
            assert.equal(
                new Set(items.map((item) => item.value)).size,
                items.length
            );
            for (const item of items) assert.ok(item.label, item.value);
            for (const input of inputs.filter((input) => !input.disabled))
                assert.ok(input.labels.length, input.id);
            const changes = [],
                actions = [];
            view.root.addEventListener('valuechange', (event) =>
                changes.push(event.detail)
            );
            view.root.addEventListener('action', (event) =>
                actions.push(event.detail)
            );
            let submissions = 0;
            view.document.addEventListener('submit', (event) => {
                submissions++;
                assert.equal(event.target.checkValidity(), true);
                assert.equal(
                    new view.window.FormData(event.target).get('website'),
                    'https://flowbite.com'
                );
                assert.equal(
                    new view.window.FormData(event.target).get('phone'),
                    '123-45-678'
                );
            });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal(
                changes.filter((event) => event.source === 'agent').length,
                name === 'disabled' ? 0 : inputs.length
            );
            assert.ok(changes.every((event) => event.source === 'agent'));
            assert.equal(submissions, name === 'default' ? 1 : 0);
            if (['search', 'dropdown'].includes(name))
                assert.ok(
                    actions.some(
                        (event) =>
                            event.source === 'agent' &&
                            event.value.label === 'Search'
                    )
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

test('helper text, validation errors, and native constraints are available to agents', async () => {
    for (const name of ['helper-text', 'validation', 'default']) {
        const view = await fixture(name);
        try {
            const fields = Object.values((await view.snapshot()).value);
            if (name === 'helper-text')
                assert.match(
                    fields[0].description,
                    /We’ll never share your details/
                );
            if (name === 'validation') {
                assert.equal(fields[0].invalid, false);
                assert.equal(fields[1].invalid, true);
                assert.match(fields[1].description, /Some error message/);
            }
            if (name === 'default') {
                const phone = fields.find((field) => field.type === 'tel');
                assert.equal(
                    phone.constraints.pattern,
                    '[0-9]{3}-[0-9]{2}-[0-9]{3}'
                );
                await view.act('setValue', [phone.id, 'invalid']);
                assert.equal(
                    (await view.snapshot()).value[phone.id].invalid,
                    true
                );
                await view.act('setValue', [phone.id, '123-45-678']);
                assert.equal(
                    (await view.snapshot()).value[phone.id].invalid,
                    false
                );
                const input = view.document.getElementById(phone.id);
                input.setAttribute('maxlength', '10');
                await turn();
                assert.equal(
                    (await view.snapshot()).value[phone.id].constraints
                        .maxlength,
                    '10'
                );
                const password = fields.find(
                    (field) => field.type === 'password'
                );
                await view.act('setValue', [password.id, 'private-password']);
                const entry = await view.snapshot();
                assert.equal(entry.value[password.id].filled, true);
                assert.ok(!JSON.stringify(entry).includes('private-password'));
            }
        } finally {
            view.close();
        }
    }
});

test('disabled, read-only, and canceled edits preserve the original values', async () => {
    const disabled = await fixture('disabled');
    try {
        for (const input of disabled.document.querySelectorAll('input')) {
            assert.equal(
                (await disabled.act('setValue', [input.id, 'changed'])).ok,
                false
            );
        }
        const readOnly = disabled.document.querySelector('[readonly]');
        readOnly.disabled = false;
        await turn();
        assert.equal(
            (await disabled.act('setValue', [readOnly.id, 'changed'])).ok,
            false
        );
    } finally {
        disabled.close();
    }
    const view = await fixture('search');
    try {
        const input = view.document.querySelector('input');
        const cancel = (event) => event.preventDefault();
        view.root.addEventListener('valuechange', cancel);
        await view.act('setValue', [input.id, 'blocked']);
        assert.equal(input.value, '');
        view.root.removeEventListener('valuechange', cancel);
        input.value = 'User query';
        input.dispatchEvent(new view.window.Event('input', { bubbles: true }));
        assert.equal(
            (await view.snapshot()).value[input.id].currentValue,
            'User query'
        );
        input.focus();
        input.setSelectionRange(2, 5);
        const controller = new view.window.AbortController();
        view.root.addEventListener('valuechange', () => controller.abort(), {
            once: true,
        });
        await view.window.simulateAgent(controller.signal);
        assert.equal(input.value, 'User query');
        assert.equal(view.document.activeElement, input);
        assert.equal(input.selectionStart, 2);
        assert.equal(input.selectionEnd, 5);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});

test('category preview opens first, selects an item, then enters a search and restores', async () => {
    const view = await fixture('dropdown');
    try {
        const dropdown = view.document.querySelector('flowbite-dropdown');
        const input = view.document.querySelector('input');
        const events = [];
        dropdown.addEventListener('openchange', (event) =>
            events.push(['open', event.detail.value, event.detail.source])
        );
        dropdown.addEventListener('action', (event) =>
            events.push([
                'category',
                event.detail.value.label,
                event.detail.source,
            ])
        );
        view.root.addEventListener('valuechange', (event) =>
            events.push([
                'input',
                event.detail.value.value,
                event.detail.source,
            ])
        );
        view.root.addEventListener('action', (event) => {
            if (event.detail.value.label === 'Search')
                events.push(['search', input.value, event.detail.source]);
        });
        assert.equal(dropdown.api.isOpen(), false);
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.deepEqual(events[0], ['open', true, 'agent']);
        const category = events.findIndex(([type]) => type === 'category');
        const edit = events.findIndex(([type]) => type === 'input');
        const search = events.findIndex(([type]) => type === 'search');
        assert.ok(
            category > 0 && edit > category && search > edit,
            JSON.stringify(events)
        );
        assert.deepEqual(events[category], ['category', 'Images', 'agent']);
        assert.deepEqual(events[search], [
            'search',
            'Flowbite components',
            'agent',
        ]);
        assert.equal(dropdown.api.isOpen(), false);
        assert.equal(input.value, '');
        const trigger = dropdown.firstElementChild;
        trigger.click();
        assert.equal(dropdown.api.isOpen(), true);
        trigger.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(dropdown.api.isOpen(), false);
        assert.equal(view.document.activeElement, trigger);
        const controller = new view.window.AbortController();
        dropdown.addEventListener(
            'openchange',
            (event) => {
                if (event.detail.value) controller.abort();
            },
            { once: true }
        );
        await view.window.simulateAgent(controller.signal);
        assert.equal(dropdown.api.isOpen(), false);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
