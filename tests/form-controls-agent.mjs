import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const pages = [
    'file-input',
    'search-input',
    'number-input',
    'phone-input',
    'select',
    'textarea',
    'timepicker',
    'checkbox',
    'radio',
    'toggle',
    'range',
    'floating-label',
];
const expected = [6, 6, 13, 7, 7, 4, 10, 13, 11, 9, 6, 6];
const state = (document) =>
    [...document.querySelectorAll('input,textarea,select')].map((el) => ({
        id: el.id,
        value: el.value,
        checked: el.checked,
        selected:
            el.options && [...el.options].map((option) => option.selected),
    }));
const plain = (value) => JSON.parse(JSON.stringify(value));
async function fixture(page, name) {
    const view = await loadPreview(page, name),
        root = view.document.querySelector('flowbite-form');
    const entry = async () =>
        (await view.agent.query({ kind: 'flowbite-form' })).find(
            (item) => item.label === root.getAttribute('aria-label')
        );
    const act = async (action, args) =>
        view.agent.act({ steps: [{ ref: (await entry()).ref, action, args }] });
    return { ...view, root, entry, act };
}
for (const [index, page] of pages.entries()) {
    const source = await readFile(
        new URL(`../content/forms/${page}.md`, import.meta.url),
        'utf8'
    );
    const examples = [
        ...source.matchAll(
            /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
        ),
    ].map(([, attrs, markup]) => ({
        name: attrs.match(new RegExp(`agentic="${page}/([^"]+)"`))[1],
        markup,
    }));
    assert.equal(examples.length, expected[index], page);
    for (const { name, markup } of examples)
        test(`${page}/${name}: native styles, agent fields, interactions and restoration`, async () => {
            const view = await fixture(page, name);
            const vanilla = new JSDOM(markup),
                asset = new JSDOM(
                    await readFile(
                        new URL(
                            `../assets/agentic/${page}/${name}.html`,
                            import.meta.url
                        ),
                        'utf8'
                    )
                );
            try {
                const controls = (doc) =>
                    [
                        ...doc.querySelectorAll(
                            'form,input,textarea,select,option,label,button'
                        ),
                    ].map((el) => ({
                        tag: el.localName,
                        type: el.getAttribute('type'),
                        classes: el.className
                            .split(/\s+/)
                            .filter(Boolean)
                            .sort(),
                        placeholder: el.getAttribute('placeholder'),
                    }));
                assert.deepEqual(
                    controls(asset.window.document),
                    controls(vanilla.window.document)
                );
                const entry = await view.entry();
                assert.ok(entry, JSON.stringify(await view.agent.snapshot()));
                const items = Object.values(entry.value);
                const fields = [
                    ...view.document.querySelectorAll('input,textarea,select'),
                ].filter((el) => !el.closest('flowbite-datepicker'));
                assert.equal(
                    new Set(items.map((item) => item.id)).size,
                    items.length
                );
                for (const item of items) assert.ok(item.label, item.id);
                for (const field of fields)
                    assert.ok(entry.value[field.id], field.id);
                const saved = state(view.document),
                    events = [];
                view.root.addEventListener('valuechange', (event) =>
                    events.push(event.detail)
                );
                view.root.addEventListener('action', (event) =>
                    events.push(event.detail)
                );
                const popupTriggers = [
                    ...view.document.querySelectorAll(
                        '[data-form-dropdown-toggle],[data-form-modal-target],[data-form-drawer-target],[data-form-collapse-toggle]'
                    ),
                ];
                for (const trigger of popupTriggers)
                    assert.equal(
                        trigger.getAttribute('aria-expanded'),
                        'false'
                    );
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                if (popupTriggers.length)
                    assert.equal(
                        events[0]?.value.id,
                        popupTriggers[0].id,
                        'First action opens the popup'
                    );
                assert.deepEqual(state(view.document), saved);
                for (const trigger of popupTriggers)
                    assert.equal(
                        trigger.getAttribute('aria-expanded'),
                        'false',
                        trigger.id
                    );
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
                assert.deepEqual(view.errors, []);
            } finally {
                view.close();
                vanilla.window.close();
                asset.window.close();
            }
        });
}

test('multiple selects use arrays, reject unavailable options, and support cancellation', async () => {
    const view = await fixture('select', 'multiple-options');
    try {
        const select = view.document.querySelector('select'),
            options = [...select.options]
                .filter((option) => !option.disabled)
                .slice(1, 3)
                .map((option) => option.value);
        assert.equal(
            (await view.act('setValue', [select.id, options])).ok,
            true
        );
        assert.deepEqual(
            [...select.selectedOptions].map((option) => option.value),
            options
        );
        assert.deepEqual(
            plain((await view.entry()).value[select.id].currentValue),
            options
        );
        assert.equal(
            (await view.act('setValue', [select.id, ['missing']])).ok,
            false
        );
        view.root.addEventListener('valuechange', (event) =>
            event.preventDefault()
        );
        await view.act('setValue', [select.id, []]);
        assert.deepEqual(
            [...select.selectedOptions].map((option) => option.value),
            options
        );
        select.options[0].selected = true;
        select.dispatchEvent(
            new view.window.Event('change', { bubbles: true })
        );
        assert.deepEqual(
            [...select.selectedOptions].map((option) => option.value),
            options
        );
    } finally {
        view.close();
    }
});

test('counter actions keep native limits and can be canceled before changing the field', async () => {
    const view = await fixture('number-input', 'min-and-max-values');
    try {
        const input = view.document.querySelector('[data-form-input-counter]'),
            increment = view.document.querySelector(
                '[data-form-input-counter-increment]'
            );
        await view.act('setValue', [input.id, '99999']);
        assert.equal(input.value, input.dataset.formInputCounterMax);
        await view.act('setValue', [input.id, '2']);
        const saved = input.value;
        const cancel = (event) => event.preventDefault();
        view.root.addEventListener('action', cancel);
        await view.act('activate', [increment.id]);
        assert.equal(input.value, saved);
        view.root.removeEventListener('action', cancel);
        await view.act('activate', [increment.id]);
        assert.equal(Number(input.value), Number(saved) + 1);
        assert.equal(
            (await view.entry()).value[input.id].currentValue,
            input.value
        );
    } finally {
        view.close();
    }
});

test('file metadata stays readable, and previews preserve the selected files', async () => {
    const view = await fixture('file-input', 'multiple-files');
    try {
        const input = view.document.querySelector('input');
        const files = [
            new view.window.File(['hello'], 'notes.txt', {
                type: 'text/plain',
            }),
            new view.window.File(['image'], 'image.svg', {
                type: 'image/svg+xml',
            }),
        ];
        Object.defineProperty(input, 'files', {
            configurable: true,
            get: () => files,
        });
        input.dispatchEvent(new view.window.Event('change', { bubbles: true }));
        const field = (await view.entry()).value[input.id];
        assert.equal(field.multiple, true);
        assert.deepEqual(
            plain(field.currentValue),
            files.map(({ name, size, type }) => ({ name, size, type }))
        );
        assert.equal(
            (await view.act('setValue', [input.id, '/local/file'])).ok,
            false
        );
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(input.files, files);
    } finally {
        view.close();
    }
});

test('stopping an opening popup restores its state and clears the overlay', async () => {
    for (const [page, name, selector] of [
        [
            'timepicker',
            'timerange-with-dropdown',
            '[data-form-dropdown-toggle]',
        ],
        ['timepicker', 'modal-with-timepicker', '[data-form-modal-target]'],
        ['timepicker', 'drawer-with-timepicker', '[data-form-drawer-target]'],
    ]) {
        const view = await fixture(page, name);
        try {
            const saved = state(view.document),
                controller = new view.window.AbortController();
            view.root.addEventListener('action', () => controller.abort(), {
                once: true,
            });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert.equal(
                view.document
                    .querySelector(selector)
                    .getAttribute('aria-expanded'),
                'false'
            );
            assert.deepEqual(state(view.document), saved);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    }
});
