import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/jumbotron.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="jumbotron\/([^"]+)"/)[1],
    markup,
}));
const text = (value) => value.replace(/\s+/g, ' ').trim();
const fields = (doc) =>
    [...doc.querySelectorAll('input')].map((el) => ({
        value: el.value,
        checked: el.checked,
    }));

for (const { name, markup } of examples) {
    test(`${name}: reads hero content, preserves native controls, and restores after agent actions`, async () => {
        const view = await loadPreview('jumbotron', name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll(
                        'section,div,h1,h2,h5,p,button,a,input,label,form,iframe,svg,path,span'
                    ),
                ].map((el) => ({
                    tag: el.localName,
                    classes: (el.getAttribute('class') || '')
                        .split(/\s+/)
                        .filter(Boolean)
                        .map((c) =>
                            c
                                .replace('space-x-', 'gap-x-')
                                .replace('space-y-', 'gap-y-')
                        )
                        .sort()
                        .join(' '),
                    type: el.getAttribute('type'),
                    src: el.getAttribute('src'),
                    href: el.getAttribute('href'),
                }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            const [hero] = await view.agent.query({
                kind: 'flowbite-jumbotron',
            });
            assert.ok(hero);
            assert.equal(
                text(hero.label),
                text(view.document.querySelector('h1').textContent)
            );
            assert.deepEqual(Array.from(hero.actions), []);
            const descriptions = [...view.document.querySelectorAll('p')].map(
                (p) => text(p.textContent)
            );
            assert.deepEqual(Array.from(hero.text).map(text), descriptions);
            const buttons = await view.agent.query({ kind: 'button' });
            assert.equal(
                buttons.length,
                view.document.querySelectorAll('ui-button').length
            );
            assert.equal(
                new Set(buttons.map((b) => b.label)).size,
                buttons.length
            );
            const original = fields(view.document);
            let presses = 0;
            let changes = 0;
            let submissions = 0;
            view.document
                .querySelectorAll('ui-button,flowbite-form')
                .forEach((el) =>
                    el.addEventListener('action', (event) => {
                        assert.equal(event.detail.source, 'agent');
                        presses++;
                    })
                );
            view.document
                .querySelector('flowbite-form')
                ?.addEventListener('valuechange', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    changes++;
                });
            view.document.addEventListener('submit', (event) => {
                assert.equal(event.target.checkValidity(), true);
                assert.equal(
                    new view.window.FormData(event.target).get('email'),
                    'alex@example.com'
                );
                submissions++;
            });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal(presses, name === 'cards' ? 3 : 2);
            assert.equal(
                changes,
                name === 'authentication' ? 3 : name === 'gradient' ? 1 : 0
            );
            assert.equal(submissions, name === 'authentication' ? 1 : 0);
            assert.deepEqual(fields(view.document), original);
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

test('sign-in validates native fields, omits passwords from snapshots, and allows cancellation', async () => {
    const view = await loadPreview('jumbotron', 'authentication');
    try {
        const root = view.document.querySelector('flowbite-form');
        const act = async (action, args) => {
            const [form] = await view.agent.query({ kind: 'flowbite-form' });
            return view.agent.act({ steps: [{ ref: form.ref, action, args }] });
        };
        let submissions = 0;
        view.document.addEventListener('submit', () => submissions++);
        await act('press', ['Login to your account']);
        assert.equal(submissions, 0);
        await act('setValue', ['email', 'person@example.com']);
        await act('setValue', ['password', 'private-input-value']);
        assert.ok(
            !JSON.stringify(await view.agent.snapshot()).includes(
                'private-input-value'
            )
        );
        await act('press', ['Login to your account']);
        assert.equal(submissions, 1);
        root.addEventListener('action', (event) => event.preventDefault());
        await act('press', ['Login to your account']);
        assert.equal(submissions, 1);
        const original = fields(view.document);
        const abort = new view.window.AbortController();
        root.addEventListener('valuechange', () => abort.abort(), {
            once: true,
        });
        await view.window.simulateAgent(abort.signal);
        await turn();
        assert.deepEqual(fields(view.document), original);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});

test('search action observes filled input and restores existing text and selection', async () => {
    const view = await loadPreview('jumbotron', 'gradient');
    try {
        const input = view.document.querySelector('input');
        const root = view.document.querySelector('flowbite-form');
        input.value = 'Existing search';
        input.setSelectionRange(2, 6);
        input.focus();
        root.api.sync();
        let searched;
        root.addEventListener('action', () => {
            searched = input.value;
        });
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(searched, 'Flowbite project');
        assert.equal(input.value, 'Existing search');
        assert.equal(input.selectionStart, 2);
        assert.equal(input.selectionEnd, 6);
        assert.equal(view.document.activeElement, input);
    } finally {
        view.close();
    }
});

test('stopping after a CTA prevents later actions and clears the selection', async () => {
    const view = await loadPreview('jumbotron', 'default');
    try {
        const abort = new view.window.AbortController();
        let presses = 0;
        view.document.querySelectorAll('ui-button').forEach((button) =>
            button.addEventListener('action', () => {
                presses++;
                abort.abort();
            })
        );
        await view.window.simulateAgent(abort.signal);
        assert.equal(presses, 1);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});
