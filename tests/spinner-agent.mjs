import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/spinner.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="spinner\/([^"]+)"/)[1],
    markup,
}));

for (const { name, markup } of examples) {
    test(`${name}: reads every spinner without changing its markup or activating buttons`, async () => {
        const view = await loadPreview('spinner', name);
        const vanilla = new JSDOM(markup);
        try {
            const wrapper = view.document.getElementById('exampleWrapper');
            const copy = wrapper.cloneNode(true);
            copy.querySelectorAll('flowbite-spinner').forEach((host) =>
                host.replaceWith(...host.childNodes)
            );
            const shape = (root) =>
                [...root.querySelectorAll('*')].map((el) => ({
                    tag: el.localName,
                    classes: el.getAttribute('class'),
                    role: el.getAttribute('role'),
                    svg: el.getAttribute('d') || el.getAttribute('viewBox'),
                    children: [...el.children].map((child) => child.localName),
                    text: el.textContent.replace(/\s+/g, ' ').trim(),
                }));
            assert.deepEqual(shape(copy), shape(vanilla.window.document.body));
            const hosts = [...wrapper.querySelectorAll('flowbite-spinner')];
            const entries = await view.agent.query({
                kind: 'flowbite-spinner',
            });
            assert.equal(entries.length, hosts.length);
            assert.equal(
                entries.length,
                {
                    default: 1,
                    colors: 7,
                    sizes: 4,
                    alignment: 3,
                    card: 1,
                    progress: 1,
                    buttons: 1,
                }[name]
            );
            assert.equal(
                new Set(entries.map((entry) => entry.label)).size,
                entries.length
            );
            for (const host of hosts) {
                const root = host.firstElementChild;
                const entry = entries.find(
                    (item) => item.label === root.getAttribute('aria-label')
                );
                assert.ok(entry?.label);
                assert.equal(entry.value.loading, true);
                assert.equal(entry.value.message, 'Loading...');
                assert.deepEqual(Array.from(entry.actions), []);
                assert.equal(root.querySelectorAll('.animate-spin').length, 1);
                const result = await view.agent.act({
                    steps: [{ ref: entry.ref, action: 'press' }],
                });
                assert.equal(
                    result.ok,
                    false,
                    'Loading indicators have no press action'
                );
            }
            const original = wrapper.innerHTML;
            let clicks = 0;
            wrapper.addEventListener('click', () => clicks++);
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            assert.equal(wrapper.innerHTML, original);
            assert.equal(clicks, 0);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.equal(
                (await view.agent.query({ kind: 'flowbite-spinner' })).length,
                hosts.length
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('message changes, hiding, removal, and reinsertion produce fresh loading readings', async () => {
    const view = await loadPreview('spinner', 'progress');
    try {
        const host = view.document.querySelector('flowbite-spinner');
        const root = host.firstElementChild;
        const message = root.querySelector('[data-spinner-message]');
        root.setAttribute('aria-label', 'Preparing download');
        message.textContent = 'Converting image...';
        await turn();
        let [entry] = await view.agent.query({ kind: 'flowbite-spinner' });
        assert.equal(entry.label, 'Preparing download');
        assert.equal(entry.value.message, 'Converting image...');
        message.firstChild.data = 'Finishing conversion...';
        await turn();
        [entry] = await view.agent.query({ kind: 'flowbite-spinner' });
        assert.equal(entry.value.message, 'Finishing conversion...');
        host.hidden = true;
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-spinner' })).length,
            0
        );
        host.hidden = false;
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-spinner' })).length,
            1
        );
        const content = view.document.createElement('span');
        content.textContent = 'Ready';
        host.replaceWith(content);
        await turn();
        assert.equal(
            (await view.agent.query({ kind: 'flowbite-spinner' })).length,
            0
        );
        message.textContent = 'Preparing another image...';
        content.replaceWith(host);
        await turn();
        [entry] = await view.agent.query({ kind: 'flowbite-spinner' });
        assert.equal(entry.value.message, 'Preparing another image...');
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('the loading button exposes its current text without an agent press action', async () => {
    const view = await loadPreview('spinner', 'buttons');
    try {
        const button = view.document.querySelector('button');
        assert.equal(button.getAttribute('aria-busy'), 'true');
        const text = [...button.childNodes].find(
            (node) =>
                node.nodeType === 3 && node.textContent.includes('Loading')
        );
        text.textContent = 'Submitting form...';
        await turn();
        const [entry] = await view.agent.query({ kind: 'flowbite-spinner' });
        assert.equal(entry.value.message, 'Submitting form...');
        assert.deepEqual(Array.from(entry.actions), []);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('canceling and repeating the preview preserves every spinner and removes its selection', async () => {
    const view = await loadPreview('spinner', 'colors');
    try {
        const wrapper = view.document.getElementById('exampleWrapper');
        const original = wrapper.innerHTML;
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
        assert.equal(wrapper.innerHTML, original);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
