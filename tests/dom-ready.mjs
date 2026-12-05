import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';

// Run npm run build:lib before this test.
const require = createRequire(import.meta.url);
const { default: Events } = require('../lib/cjs/dom/events.js');

for (const state of ['loading', 'interactive', 'complete']) {
    test(`DOM-ready initialization runs once when loaded during ${state}`, (t) => {
        const dom = new JSDOM('');
        const previousWindow = globalThis.window;
        globalThis.window = dom.window;
        t.after(() => {
            globalThis.window = previousWindow;
            dom.window.close();
        });
        Object.defineProperty(dom.window.document, 'readyState', {
            value: state,
        });
        let calls = 0;
        new Events('DOMContentLoaded', [() => calls++]).init();
        assert.equal(calls, state === 'loading' ? 0 : 1);
        dom.window.dispatchEvent(new dom.window.Event('DOMContentLoaded'));
        assert.equal(calls, 1);
        dom.window.dispatchEvent(new dom.window.Event('load'));
        assert.equal(calls, 1);
    });
}

test('repeatable navigation events keep their existing behavior', (t) => {
    const dom = new JSDOM('');
    const previousWindow = globalThis.window;
    globalThis.window = dom.window;
    t.after(() => {
        globalThis.window = previousWindow;
        dom.window.close();
    });
    let calls = 0;
    new Events('turbo:load', [() => calls++]).init();
    assert.equal(calls, 0);
    dom.window.dispatchEvent(new dom.window.Event('turbo:load'));
    dom.window.dispatchEvent(new dom.window.Event('turbo:load'));
    assert.equal(calls, 2);
});
