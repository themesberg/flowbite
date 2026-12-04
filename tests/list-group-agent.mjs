import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/list-group.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="list-group\/([^"]+)"/)[1],
    markup,
}));
const counts = {
    default: 4,
    links: 4,
    buttons: 5,
    icons: 4,
    features: 7,
    statistics: 10,
    avatars: 5,
};
const plain = (value) => JSON.parse(JSON.stringify(value));
const text = (value) => value.replace(/\s+/g, ' ').trim();
const snapshot = async (view) =>
    (await view.agent.query({ kind: 'flowbite-list-group' }))[0];

for (const { name, markup } of examples) {
    test(`${name}: reads row details, preserves list layout markup, and simulates enabled actions`, async () => {
        const view = await loadPreview('list-group', name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll(
                        'ul,li,div,a,button,img,p,h5,span,svg,path'
                    ),
                ]
                    .filter(
                        (el) =>
                            !el.closest('[role="tooltip"],ui-tooltip-content')
                    )
                    .map((el) => ({
                        tag: el.localName,
                        // The native last button inherits an end margin because
                        // its hidden tooltip follows it in the space-x container.
                        classes: (
                            (el.getAttribute('class') || '') +
                            (el.hasAttribute('data-tooltip-target')
                                ? ' me-1.5'
                                : '')
                        )
                            .split(/\s+/)
                            .filter(Boolean)
                            .map((c) => c.replace('space-x-', 'gap-x-'))
                            .sort()
                            .join(' '),
                        src: el.getAttribute('src'),
                        href: el.getAttribute('href'),
                        disabled: el.hasAttribute('disabled'),
                        current: el.getAttribute('aria-current'),
                    }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            // Direct li children keep space-y and divide-y selectors working.
            view.document.querySelectorAll('ul').forEach((list) => {
                assert.ok(
                    [...list.children].every(
                        (child) => child.localName === 'li'
                    )
                );
            });
            const list = await snapshot(view);
            assert.equal(list.items.length, counts[name]);
            assert.equal(list.value.length, counts[name]);
            assert.equal(
                new Set(list.items.map((row) => row.value)).size,
                counts[name]
            );
            assert.deepEqual(Array.from(list.actions), []);
            if (['links', 'buttons', 'icons'].includes(name))
                assert.equal(list.value[0].current, 'true');
            if (name === 'buttons')
                assert.equal(list.value.at(-1).disabled, true);
            if (name === 'features')
                assert.deepEqual(
                    Array.from(list.value, (row) => row.included),
                    [true, true, true, false, false, false, false]
                );
            if (name === 'statistics') {
                assert.equal(list.value[0].label, 'Electronics');
                assert.equal(list.value[0].description, '$5B');
            }
            if (name === 'avatars') {
                assert.equal(list.value[0].label, 'Neil Sims');
                assert.equal(list.value[0].description, 'neil@windster.com');
                const buttons = await view.agent.query({ kind: 'button' });
                assert.equal(buttons.length, 10);
                assert.equal(
                    new Set(buttons.map((button) => button.label)).size,
                    10
                );
            }
            const presses = [];
            const openings = [];
            view.document.querySelectorAll('ui-button').forEach((button) =>
                button.addEventListener('action', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    presses.push(
                        button.firstElementChild.getAttribute('aria-label')
                    );
                })
            );
            view.document.querySelectorAll('ui-tooltip').forEach((popup) =>
                popup.addEventListener('openchange', (event) => {
                    if (event.detail.value) openings.push(event.detail.source);
                })
            );
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.deepEqual(
                presses,
                ['links', 'buttons', 'icons'].includes(name)
                    ? ['Settings', 'Messages']
                    : name === 'avatars'
                    ? ['Follow Neil Sims']
                    : []
            );
            assert.deepEqual(openings, name === 'avatars' ? ['agent'] : []);
            assert.deepEqual(
                plain((await snapshot(view)).value),
                plain(list.value)
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.ok(
                [...view.document.querySelectorAll('ui-tooltip')].every(
                    (popup) => !popup.api.isOpen()
                )
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('snapshots track row edits, new rows, feature availability, and current state', async () => {
    for (const [name, selector, value, field] of [
        ['features', '[data-list-group-label]', '5 team members', 'label'],
        ['statistics', '[data-list-group-description]', '$6B', 'description'],
        [
            'avatars',
            '[data-list-group-description]',
            'neil@example.com',
            'description',
        ],
    ]) {
        const view = await loadPreview('list-group', name);
        try {
            view.document.querySelector(selector).textContent = value;
            await turn();
            assert.equal((await snapshot(view)).value[0][field], value);
            if (name === 'features') {
                view.document
                    .querySelector('[data-list-group-included]')
                    .setAttribute('data-list-group-included', 'false');
                await turn();
                assert.equal((await snapshot(view)).value[0].included, false);
            }
        } finally {
            view.close();
        }
    }
    const view = await loadPreview('list-group', 'links');
    try {
        const rows = [
            ...view.document.querySelectorAll('[data-list-group-item]'),
        ];
        rows[0].removeAttribute('aria-current');
        rows[1].setAttribute('aria-current', 'page');
        await turn();
        assert.equal((await snapshot(view)).value[0].current, false);
        assert.equal((await snapshot(view)).value[1].current, 'page');
        const extra = rows[3].parentElement.cloneNode(true);
        extra.querySelector('a').setAttribute('data-list-group-item', 'help');
        extra.querySelector('a').setAttribute('aria-label', 'Help');
        rows[3].parentElement.after(extra);
        await turn();
        assert.equal((await snapshot(view)).items.length, 5);
        extra.remove();
        await turn();
        assert.equal((await snapshot(view)).items.length, 4);
    } finally {
        view.close();
    }
});

test('disabled buttons cannot be pressed; native controls and tooltips still work', async () => {
    const view = await loadPreview('list-group', 'buttons');
    try {
        const download = view.document.querySelector('button[disabled]');
        let clicks = 0;
        download.addEventListener('click', () => clicks++);
        const [button] = await view.agent.query({
            kind: 'button',
            text: 'Download',
        });
        const result = await view.agent.act({
            steps: [{ ref: button.ref, action: 'press' }],
        });
        assert.equal(result.ok, false);
        assert.equal(clicks, 0);
        download.closest('ui-button').removeAttribute('disabled');
        await turn();
        assert.equal((await snapshot(view)).value.at(-1).disabled, false);
        download.click();
        assert.equal(clicks, 1);
    } finally {
        view.close();
    }
    const users = await loadPreview('list-group', 'avatars');
    try {
        const popup = users.document.querySelector('ui-tooltip');
        users.document.dispatchEvent(
            new users.window.KeyboardEvent('keydown', {
                key: 'Tab',
                bubbles: true,
            })
        );
        popup.querySelector('button').focus();
        await turn();
        assert.equal(popup.api.isOpen(), true);
        popup.querySelector('button').dispatchEvent(
            new users.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        await turn();
        assert.equal(popup.api.isOpen(), false);
    } finally {
        users.close();
    }
});

test('canceling inside tooltip open restores its state and focus, and allows replay', async () => {
    const view = await loadPreview('list-group', 'avatars');
    try {
        const controller = new view.window.AbortController();
        const popup = view.document.querySelector('ui-tooltip');
        const input = view.document.createElement('input');
        view.document.body.append(input);
        input.focus();
        const cancel = (event) => {
            if (event.detail.value) controller.abort();
        };
        popup.addEventListener('openchange', cancel);
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(controller.signal.aborted, true);
        assert.equal(popup.api.isOpen(), false);
        assert.equal(view.document.activeElement, input);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        popup.removeEventListener('openchange', cancel);
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(popup.api.isOpen(), false);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
