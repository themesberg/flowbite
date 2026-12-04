import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/gallery.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="gallery\/([^"]+)"/)[1],
    markup,
}));

for (const { name, markup } of examples) {
    test(`${name}: preserves native images and exposes accurate read-only descriptions`, async () => {
        const view = await loadPreview('gallery', name);
        const native = new JSDOM(markup);
        try {
            const images = (doc) =>
                [...doc.querySelectorAll('img')].map((image) => ({
                    src: image.getAttribute('src'),
                    classes: image.className.split(/\s+/).sort().join(' '),
                }));
            assert.deepEqual(
                images(view.document),
                images(native.window.document)
            );
            const entries = await view.agent.query({
                kind: 'flowbite-gallery-image',
            });
            if (!view.document.querySelector('ui-carousel'))
                assert.equal(
                    entries.length,
                    images(native.window.document).length
                );
            for (const entry of entries) {
                const image = [...view.document.querySelectorAll('img')].find(
                    (image) => image.alt === entry.label
                );
                assert.ok(image, entry.label);
                assert.deepEqual(Array.from(entry.actions), []);
                assert.equal(
                    image.parentElement.getAttribute('aria-label'),
                    image.alt
                );
            }
            if (['default', 'masonry', 'featured', 'quad'].includes(name)) {
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            native.window.close();
        }
    });
}

const visible = (doc) =>
    [...doc.querySelectorAll('[data-gallery-category]')]
        .filter((item) => !item.hidden)
        .map((item) => item.dataset.galleryCategory);

test('category actions filter snapshots, report their source, and respect cancellation', async () => {
    const view = await loadPreview('gallery', 'filters');
    try {
        const group = view.document.querySelector('ui-toggle-group');
        const [entry] = await view.agent.query({
            kind: 'toggle',
            text: 'Gallery categories',
        });
        assert.ok(entry.actions.includes('setValue'));
        const changes = [];
        group.addEventListener('valuechange', (event) =>
            changes.push(event.detail.source)
        );
        const result = await view.agent.act({
            steps: [{ ref: entry.ref, action: 'setValue', args: [['shoes']] }],
        });
        assert.ok(result.ok, JSON.stringify(result));
        await turn();
        assert.deepEqual(visible(view.document), ['shoes', 'shoes']);
        assert.deepEqual(changes, ['agent']);
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-gallery-image' })).length,
            2
        );
        assert.equal(
            group
                .querySelector('[value="shoes"] button')
                .getAttribute('aria-pressed'),
            'true'
        );
        group.addEventListener(
            'valuechange',
            (event) => event.preventDefault(),
            { once: true }
        );
        group.querySelector('[value="bags"] button').click();
        await turn();
        assert.deepEqual(visible(view.document), ['shoes', 'shoes']);
        group.querySelector('[value="bags"] button').click();
        await turn();
        assert.deepEqual(visible(view.document), ['bags', 'bags', 'bags']);
        group.querySelector('[value="bags"] button').click();
        await turn();
        assert.deepEqual(
            Array.from(group.value),
            ['bags'],
            'One category stays selected'
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

for (const abort of [false, true]) {
    test(`filter simulation ${
        abort ? 'cancels' : 'finishes'
    } and restores the original category`, async () => {
        const view = await loadPreview('gallery', 'filters');
        try {
            const group = view.document.querySelector('ui-toggle-group');
            group.api.setValue(['bags']);
            await turn();
            const controller = new view.window.AbortController();
            const values = [];
            group.addEventListener('valuechange', (event) => {
                if (event.detail.source !== 'agent') return;
                values.push(...event.detail.value);
                if (abort) controller.abort();
            });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert.deepEqual(
                values,
                abort ? ['shoes'] : ['shoes', 'gaming', 'all']
            );
            assert.deepEqual(Array.from(group.value), ['bags']);
            assert.deepEqual(visible(view.document), ['bags', 'bags', 'bags']);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}
