import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/indicators.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="indicators\/([^"]+)"/)[1],
    markup,
}));
const counts = {
    default: 9,
    legend: 4,
    count: 1,
    status: 2,
    badge: 2,
    stepper: 8,
    loading: 1,
    spinner: 1,
    position: 9,
};

for (const { name, markup } of examples) {
    test(`${name}: reads current descriptions, preserves markup, and simulates supported interactions`, async () => {
        const view = await loadPreview('indicators', name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll('div,span,img,button,ol,li,h3,svg,path'),
                ].map((el) => ({
                    tag: el.localName,
                    classes: (el.getAttribute('class') || '')
                        .split(/\s+/)
                        .sort()
                        .join(' '),
                    src: el.getAttribute('src'),
                }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            const entries = await view.agent.query({
                kind: 'flowbite-indicator',
            });
            assert.equal(entries.length, counts[name]);
            assert.equal(
                new Set(entries.map((entry) => entry.label)).size,
                entries.length
            );
            const descriptions = [
                ...view.document.querySelectorAll(
                    'flowbite-indicator-description'
                ),
            ].map((part) => part.textContent.trim());
            for (const [i, entry] of entries.entries()) {
                assert.deepEqual(Array.from(entry.actions), []);
                assert.equal(entry.text.join(' '), descriptions[i]);
            }
            for (const root of view.document.querySelectorAll(
                'flowbite-indicator'
            )) {
                const id =
                    root.firstElementChild.getAttribute('aria-describedby');
                assert.equal(
                    view.document.getElementById(id),
                    root.querySelector('flowbite-indicator-description')
                );
            }
            let presses = 0;
            view.document
                .querySelector('ui-button')
                ?.addEventListener('action', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    presses++;
                });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal(presses, name === 'count' ? 1 : 0);
            assert.deepEqual(
                [
                    ...view.document.querySelectorAll(
                        'flowbite-indicator-description'
                    ),
                ].map((part) => part.textContent.trim()),
                descriptions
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

test('updated counts and availability are reflected in fresh snapshots', async () => {
    for (const [name, value] of [
        ['count', '12'],
        ['status', 'Away'],
    ]) {
        const view = await loadPreview('indicators', name);
        try {
            const root = view.document.querySelector('flowbite-indicator');
            root.querySelector('flowbite-indicator-description').textContent =
                value;
            root.firstElementChild.setAttribute(
                'aria-label',
                name === 'count' ? 'Unread messages' : 'Account status'
            );
            await turn();
            const entry = (
                await view.agent.query({ kind: 'flowbite-indicator' })
            ).find(
                (item) =>
                    item.label ===
                    root.firstElementChild.getAttribute('aria-label')
            );
            assert.deepEqual(Array.from(entry.text), [value]);
            assert.deepEqual(Array.from(entry.actions), []);
        } finally {
            view.close();
        }
    }
});

test('the Messages button supports native and agent presses, and respects disabled state without changing the count', async () => {
    const view = await loadPreview('indicators', 'count');
    try {
        const root = view.document.querySelector('ui-button');
        const button = root.querySelector('button');
        assert.equal(
            view.document
                .getElementById(button.getAttribute('aria-describedby'))
                .textContent.trim(),
            '8'
        );
        let clicks = 0;
        button.addEventListener('click', () => clicks++);
        const [entry] = await view.agent.query({
            kind: 'button',
            text: 'Messages',
        });
        assert.ok(entry.actions.includes('press'));
        const result = await view.agent.act({
            steps: [{ ref: entry.ref, action: 'press' }],
        });
        assert.ok(result.ok, JSON.stringify(result));
        assert.equal(clicks, 1);
        root.setAttribute('disabled', '');
        await turn();
        const disabled = await view.agent.act({
            steps: [{ ref: entry.ref, action: 'press' }],
        });
        assert.equal(disabled.ok, false);
        assert.equal(clicks, 1);
        root.removeAttribute('disabled');
        await turn();
        button.click();
        assert.equal(clicks, 2);
        assert.equal(
            view.document
                .querySelector('flowbite-indicator-description')
                .textContent.trim(),
            '8'
        );
    } finally {
        view.close();
    }
});

test('canceling an indicator tour removes the overlay and prevents subsequent button actions', async () => {
    const view = await loadPreview('indicators', 'count');
    try {
        let clicks = 0;
        view.document
            .querySelector('button')
            .addEventListener('click', () => clicks++);
        const controller = new view.window.AbortController();
        const observer = new view.window.MutationObserver(() => {
            if (
                view.document.querySelector(
                    '.docs-agent-highlight:not([hidden])'
                )
            )
                controller.abort();
        });
        observer.observe(view.document.body, {
            subtree: true,
            childList: true,
            attributes: true,
        });
        await view.window.simulateAgent(controller.signal);
        observer.disconnect();
        assert.ok(controller.signal.aborted);
        assert.equal(clicks, 0);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
