import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/toast.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="toast\/([^"]+)"/)[1],
    markup,
}));
const plain = (value) => JSON.parse(JSON.stringify(value));
const snapshot = (view) => view.agent.query({ kind: 'flowbite-toast' });
const act = (view, entry, action, args = []) =>
    view.agent.act({ steps: [{ ref: entry.ref, action, args }] });

for (const { name, markup } of examples) {
    test(`${name}: preserves toast markup, reads messages, and restores real agent actions`, async () => {
        const view = await loadPreview('toast', name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll('*'),
                ].map((el) => ({
                    tag:
                        el.localName === 'flowbite-toast'
                            ? 'div'
                            : el.localName,
                    class: el.getAttribute('class'),
                    text: el.textContent.replace(/\s+/g, ' ').trim(),
                    href: el.getAttribute('href'),
                    src: el.getAttribute('src'),
                    path: el.getAttribute('d'),
                    type: el.getAttribute('type'),
                }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            assert.equal(
                view.document.querySelector('[data-dismiss-target]'),
                null
            );
            const initial = await snapshot(view);
            assert.equal(
                initial.length,
                name === 'colors' ? 3 : name === 'positioning' ? 4 : 1
            );
            assert.ok(
                initial.every((entry) => entry.label && entry.value.message)
            );
            assert.equal(
                new Set(initial.map((entry) => entry.label)).size,
                initial.length
            );
            assert.deepEqual(
                Array.from(initial)
                    .flatMap((entry) => [...entry.actions])
                    .sort(),
                name === 'positioning'
                    ? []
                    : name === 'colors'
                    ? [
                          'dismiss',
                          'dismiss',
                          'dismiss',
                          'press',
                          'press',
                          'press',
                      ]
                    : ['default', 'simple'].includes(name)
                    ? ['dismiss', 'press']
                    : name === 'progress'
                    ? ['activate', 'press']
                    : ['activate', 'dismiss', 'press']
            );
            const roots = [...view.document.querySelectorAll('flowbite-toast')];
            const events = [],
                clicks = [],
                changes = [];
            roots.forEach((root) => {
                root.addEventListener('action', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    events.push(event.detail.value.value);
                });
                root.addEventListener('openchange', (event) => {
                    if (event.detail.value === false) {
                        assert.equal(event.detail.source, 'agent');
                        changes.push(root.id);
                    }
                });
                root.querySelectorAll('[data-toast-action]').forEach((button) =>
                    button.addEventListener('click', () =>
                        clicks.push(button.dataset.toastAction)
                    )
                );
            });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            const actions = Array.from(initial).flatMap((entry) =>
                entry.value.actions
                    .filter((action) => !action.dismiss)
                    .map((action) => action.value)
            );
            assert.deepEqual(events, actions);
            assert.deepEqual(clicks, actions);
            assert.equal(
                changes.length,
                roots.filter((root) => root.hasAttribute('dismissible')).length
            );
            assert.ok(roots.every((root) => root.api.isOpen() && !root.hidden));
            assert.deepEqual(
                plain((await snapshot(view)).map((entry) => entry.value)),
                plain(initial.map((entry) => entry.value))
            );
            assert.equal(
                view.document.getElementById('exampleWrapper').style.minHeight,
                ''
            );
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

test('dismissal is cancelable, honors native disabled buttons, and recovers focus', async () => {
    const view = await loadPreview('toast', 'colors');
    try {
        const [root, next] = view.document.querySelectorAll('flowbite-toast');
        const [entry] = await snapshot(view);
        const block = (event) => event.preventDefault();
        root.addEventListener('openchange', block);
        await act(view, entry, 'dismiss');
        assert.equal(root.api.isOpen(), true);
        root.removeEventListener('openchange', block);
        const button = root.querySelector('button');
        button.disabled = true;
        await turn();
        assert.equal((await snapshot(view))[0].value.actions[0].disabled, true);
        assert.equal((await act(view, entry, 'dismiss')).ok, false);
        assert.equal(root.api.isOpen(), true);
        button.disabled = false;
        button.focus();
        button.click();
        await turn();
        assert.equal(root.api.isOpen(), false);
        assert.equal((await snapshot(view)).length, 2);
        assert.equal(view.document.activeElement, next.querySelector('button'));
        root.api.restore();
        await turn();
        assert.equal((await snapshot(view)).length, 3);
    } finally {
        view.close();
    }
});

test('actions validate IDs and disabled controls; native and agent events identify their source', async () => {
    const view = await loadPreview('toast', 'undo');
    try {
        const root = view.document.querySelector('flowbite-toast');
        const button = root.querySelector('[data-toast-action]');
        const [entry] = await snapshot(view);
        const events = [];
        root.addEventListener('action', (event) =>
            events.push(event.detail.source)
        );
        assert.equal(
            (await act(view, entry, 'activate', ['missing'])).ok,
            false
        );
        button.setAttribute('aria-disabled', 'true');
        await turn();
        assert.equal((await act(view, entry, 'activate', ['undo'])).ok, false);
        assert.deepEqual(events, []);
        button.removeAttribute('aria-disabled');
        button.click();
        await act(view, entry, 'activate', ['undo']);
        assert.deepEqual(events, ['programmatic', 'agent']);
    } finally {
        view.close();
    }
});

test('progress and messages stay synchronized and expose no unsupported dismissal', async () => {
    const view = await loadPreview('toast', 'progress');
    try {
        const [entry] = await snapshot(view);
        assert.equal(entry.value.progress.value, 75);
        assert.equal(entry.value.progress.max, 100);
        assert.equal((await act(view, entry, 'dismiss')).ok, false);
        const progress = view.document.querySelector('[data-toast-progress]');
        progress.setAttribute('aria-valuenow', '90');
        progress.firstElementChild.style.width = '90%';
        progress.nextElementSibling.textContent = '90%';
        await turn();
        const [updated] = await snapshot(view);
        assert.equal(updated.value.progress.value, 90);
        assert.match(updated.value.message, /90%/);
        assert.doesNotMatch(
            updated.value.message,
            /Cancel upload|Go to uploads|Refresh icon/
        );
    } finally {
        view.close();
    }
});

test('positioned notifications remain read-only', async () => {
    const view = await loadPreview('toast', 'positioning');
    try {
        for (const entry of await snapshot(view)) {
            assert.deepEqual([...entry.actions], []);
            assert.equal((await act(view, entry, 'dismiss')).ok, false);
            assert.equal(
                (await act(view, entry, 'activate', ['close'])).ok,
                false
            );
        }
    } finally {
        view.close();
    }
});

test('simulation preserves an already dismissed notification', async () => {
    const view = await loadPreview('toast', 'colors');
    try {
        const root = view.document.querySelector('flowbite-toast');
        root.querySelector('button').click();
        await turn();
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(root.api.isOpen(), false);
        assert.equal((await snapshot(view)).length, 2);
    } finally {
        view.close();
    }
});

for (const phase of ['reading', 'action', 'dismissal']) {
    test(`abort during ${phase} restores the toast and clears selection`, async () => {
        const view = await loadPreview('toast', 'undo');
        try {
            const root = view.document.querySelector('flowbite-toast');
            const controller = new view.window.AbortController();
            if (phase !== 'reading')
                root.addEventListener(
                    phase === 'action' ? 'action' : 'openchange',
                    () => controller.abort(),
                    { once: true }
                );
            const simulation = view.window.simulateAgent(controller.signal);
            if (phase === 'reading') controller.abort();
            await simulation;
            await turn();
            assert.equal(controller.signal.aborted, true);
            assert.equal(root.api.isOpen(), true);
            assert.equal(root.hidden, false);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.equal(
                view.document.getElementById('exampleWrapper').style.minHeight,
                ''
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}
