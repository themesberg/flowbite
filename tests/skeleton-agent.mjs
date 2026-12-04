import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/skeleton.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="skeleton\/([^"]+)"/)[1],
    markup,
}));

for (const { name, markup } of examples) {
    test(`${name}: reads loading status without changing the skeleton`, async () => {
        const view = await loadPreview('skeleton', name);
        const vanilla = new JSDOM(markup);
        try {
            const shape = (root) =>
                [...root.querySelectorAll('div,span,svg,path')].map((el) => ({
                    tag: el.localName,
                    classes: el.getAttribute('class'),
                    role: el.getAttribute('role'),
                    children: [...el.children].map((child) => child.localName),
                    text: el.localName === 'span' ? el.textContent : null,
                }));
            assert.deepEqual(
                shape(view.document.getElementById('exampleWrapper')),
                shape(vanilla.window.document.body)
            );
            const host = view.document.querySelector('flowbite-skeleton');
            const root = host.firstElementChild;
            const entries = await view.agent.query({
                kind: 'flowbite-skeleton',
            });
            assert.equal(entries.length, 1);
            const [entry] = entries;
            assert.equal(entry.label, root.getAttribute('aria-label'));
            assert.ok(entry.label);
            assert.equal(entry.value.loading, true);
            assert.equal(entry.value.message, 'Loading...');
            assert.deepEqual(Array.from(entry.actions), []);
            assert.equal(root.getAttribute('role'), 'status');
            assert.equal(
                root.querySelectorAll('.animate-pulse').length,
                name === 'card' ? 1 : 0
            );
            const original = host.innerHTML;
            const result = await view.agent.act({
                steps: [{ ref: entry.ref, action: 'press' }],
            });
            assert.equal(
                result.ok,
                false,
                'Loading status has no press action'
            );
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            assert.equal(host.innerHTML, original);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.equal(
                (await view.agent.query({ kind: 'flowbite-skeleton' }))[0].value
                    .loading,
                true
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('loading messages and labels update; hidden and replaced skeletons leave fresh snapshots', async () => {
    const view = await loadPreview('skeleton', 'list');
    try {
        const host = view.document.querySelector('flowbite-skeleton');
        const root = host.firstElementChild;
        const message = root.querySelector('[data-skeleton-message]');
        root.setAttribute('aria-label', 'Recent orders');
        message.textContent = 'Loading recent orders...';
        await turn();
        let [entry] = await view.agent.query({ kind: 'flowbite-skeleton' });
        assert.equal(entry.label, 'Recent orders');
        assert.equal(entry.value.message, 'Loading recent orders...');
        message.firstChild.data = 'Still loading orders...';
        await turn();
        [entry] = await view.agent.query({ kind: 'flowbite-skeleton' });
        assert.equal(entry.value.message, 'Still loading orders...');
        host.hidden = true;
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-skeleton' })).length,
            0
        );
        host.hidden = false;
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-skeleton' })).length,
            1
        );
        const content = view.document.createElement('p');
        content.textContent = 'Orders loaded';
        host.replaceWith(content);
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-skeleton' })).length,
            0
        );
        message.textContent = 'Reloading orders...';
        content.replaceWith(host);
        await turn();
        [entry] = await view.agent.query({ kind: 'flowbite-skeleton' });
        assert.equal(entry.value.message, 'Reloading orders...');
        assert.equal(entry.value.loading, true);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('canceling and repeating the preview preserves loading content and removes the selection', async () => {
    const view = await loadPreview('skeleton', 'card');
    try {
        const host = view.document.querySelector('flowbite-skeleton');
        const original = host.innerHTML;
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
            childList: true,
            subtree: true,
            attributes: true,
        });
        await view.window.simulateAgent(controller.signal);
        observer.disconnect();
        assert.equal(controller.signal.aborted, true);
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(host.innerHTML, original);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
