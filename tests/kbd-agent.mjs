import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/kbd.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="kbd\/([^"]+)"/)[1],
    markup,
}));
const counts = {
    default: 7,
    text: 3,
    table: 8,
    arrows: 4,
    letters: 26,
    numbers: 10,
    functions: 12,
};
const text = (value) => value.replace(/\s+/g, ' ').trim();

for (const { name, markup } of examples) {
    test(`${name}: reads keys and context while preserving native semantics, focus, and content`, async () => {
        const view = await loadPreview('kbd', name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll(
                        'kbd,div,p,span,table,thead,tbody,tr,th,td,svg,path'
                    ),
                ].map((el) => ({
                    tag: el.localName,
                    classes: (el.getAttribute('class') || '')
                        .split(/\s+/)
                        .filter(Boolean)
                        .sort()
                        .join(' '),
                    role: el.getAttribute('role'),
                    tabindex: el.getAttribute('tabindex'),
                }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            const entries = await view.agent.query({ kind: 'flowbite-kbd' });
            assert.equal(entries.length, counts[name]);
            const labels = [
                ...vanilla.window.document.querySelectorAll('kbd'),
            ].map((key) => text(key.textContent));
            assert.deepEqual(
                Array.from(entries, (entry) => entry.label),
                labels
            );
            const roots = [...view.document.querySelectorAll('flowbite-kbd')];
            for (const [i, entry] of entries.entries()) {
                assert.deepEqual(Array.from(entry.actions), []);
                const description = roots[i].querySelector(
                    'flowbite-kbd-description'
                );
                if (description) {
                    assert.equal(
                        entry.text.join(' '),
                        text(description.textContent)
                    );
                    assert.equal(
                        view.document.getElementById(
                            roots[i].firstElementChild.getAttribute(
                                'aria-describedby'
                            )
                        ),
                        description
                    );
                    if (name === 'text')
                        assert.ok(
                            entry.text.join(' ').includes('Ctrl + Shift + R')
                        );
                    if (name === 'table')
                        assert.equal(
                            entry.text.join(' '),
                            text(
                                vanilla.window.document
                                    .querySelectorAll('kbd')
                                    [i].closest('tr')
                                    .querySelector('td').textContent
                            )
                        );
                }
            }
            const before =
                view.document.getElementById('exampleWrapper').innerHTML;
            const input = view.document.createElement('input');
            view.document.body.append(input);
            input.focus();
            let events = 0;
            for (const event of ['click', 'keydown', 'keyup', 'input'])
                view.document.addEventListener(event, () => events++);
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal(view.document.activeElement, input);
            assert.equal(events, 0);
            assert.equal(
                view.document.getElementById('exampleWrapper').innerHTML,
                before
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            const result = await view.agent.act({
                steps: [{ ref: entries[0].ref, action: 'press' }],
            });
            assert.equal(result.ok, false);
            assert.equal(events, 0);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('changed key labels and shortcut instructions are reflected in fresh snapshots', async () => {
    const view = await loadPreview('kbd', 'text');
    try {
        const root = view.document.querySelector('flowbite-kbd');
        root.querySelector('flowbite-kbd-label').textContent = 'Command';
        root.querySelector('flowbite-kbd-description').textContent =
            'Command + Shift + R: reload the current page.';
        await turn();
        const [key] = await view.agent.query({
            kind: 'flowbite-kbd',
            text: 'Command',
        });
        assert.equal(key.label, 'Command');
        assert.deepEqual(Array.from(key.text), [
            'Command + Shift + R: reload the current page.',
        ]);
        assert.deepEqual(Array.from(key.actions), []);
    } finally {
        view.close();
    }
});

test('canceling a key tour removes the overlay and can be replayed', async () => {
    const view = await loadPreview('kbd', 'arrows');
    try {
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
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
