import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/footer.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="footer\/([^"]+)"/)[1],
    markup,
}));
for (const { name, markup } of examples) {
    test(`${name}: reads footer content, activates links, and preserves native markup`, async () => {
        const view = await loadPreview('footer', name);
        const vanilla = new JSDOM(
            markup.replaceAll('{{< param homepage >}}', 'https://flowbite.com')
        );
        try {
            const elements = (doc) =>
                [...doc.querySelectorAll('footer,a,img,h2,ul,li,hr')].map(
                    (el) => ({
                        tag: el.localName,
                        classes: el.className
                            .split(/\s+/)
                            .filter(Boolean)
                            .sort()
                            .join(' '),
                        href: el.getAttribute('href'),
                        src: el.getAttribute('src'),
                    })
                );
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            const snapshot = await view.agent.snapshot();
            const footer = snapshot.find(
                (entry) => entry.component === 'flowbite-footer'
            );
            assert.ok(footer, JSON.stringify(snapshot));
            assert.match(footer.text.join(' '), /All Rights Reserved/);
            assert.deepEqual(Array.from(footer.actions), []);
            const links = [...view.document.querySelectorAll('ui-button > a')];
            const labels = links.map((link) => link.getAttribute('aria-label'));
            assert.equal(new Set(labels).size, labels.length);
            for (const label of labels) {
                const entry = snapshot.find(
                    (item) =>
                        item.component === 'button' && item.label === label
                );
                assert.ok(entry?.actions.includes('press'), label);
            }
            const query = await view.agent.query({
                kind: 'button',
                text: 'Privacy Policy',
            });
            assert.equal(query.length, 1);
            const actions = [];
            view.document.querySelectorAll('ui-button').forEach((button) =>
                button.addEventListener('action', (event) => {
                    if (event.detail.source === 'agent')
                        actions.push(event.detail);
                })
            );
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal(actions.length, 3);
            assert.equal(
                view.window.location.pathname,
                '/docs/components/footer/'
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

test('stopping a footer preview stops further actions and removes the selection', async () => {
    const view = await loadPreview('footer', 'social');
    try {
        const controller = new view.window.AbortController();
        let presses = 0;
        view.document.querySelectorAll('ui-button').forEach((button) =>
            button.addEventListener('action', (event) => {
                if (event.detail.source !== 'agent') return;
                presses++;
                controller.abort();
            })
        );
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(presses, 1);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('footer links report agent actions and preserve native link behavior', async () => {
    const view = await loadPreview('footer', 'default');
    try {
        const [entry] = await view.agent.query({
            kind: 'button',
            text: 'Privacy Policy',
        });
        const link = view.document.querySelector(
            'a[aria-label="Privacy Policy"]'
        );
        let clicks = 0;
        link.addEventListener('click', () => clicks++);
        const sources = [];
        link.parentElement.addEventListener('action', (event) =>
            sources.push(event.detail.source)
        );
        await view.agent.act({ steps: [{ ref: entry.ref, action: 'press' }] });
        assert.equal(clicks, 1);
        assert.deepEqual(sources, ['agent']);
        link.click();
        assert.equal(clicks, 2);
        assert.notEqual(link.getAttribute('role'), 'button');
        assert.equal(link.getAttribute('href'), '#');
    } finally {
        view.close();
    }
});
