import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/drawer.md', import.meta.url),
    'utf8'
);
const names = [...source.matchAll(/agentic="drawer\/([^"]+)"/g)].map(
    ([, name]) => name
);
for (const name of names) {
    test(`${name}: drawer opens before agent interactions and restores its closed state`, async () => {
        const view = await loadPreview('drawer', name);
        try {
            const drawer = view.document.querySelector('ui-drawer');
            assert.equal(drawer.api.isOpen(), false);
            const events = [];
            for (const type of ['openchange', 'snappointchange'])
                drawer.addEventListener(type, (event) => {
                    if (
                        event.target === drawer &&
                        event.detail.source === 'agent'
                    )
                        events.push({ type, value: event.detail.value });
                });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.deepEqual(events[0], { type: 'openchange', value: true });
            assert.equal(drawer.api.isOpen(), false);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.ok(
                [...view.document.querySelectorAll('input,textarea')].every(
                    (field) => field.value === ''
                )
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}
