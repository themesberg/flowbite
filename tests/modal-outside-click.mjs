import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';

// Run npm run build:lib before this test.
const require = createRequire(import.meta.url);
const { default: Modal } = require('../lib/cjs/components/modal/index.js');

function setup(t, options = {}) {
    const dom = new JSDOM(
        '<div id="modal"><div id="content">Dialog text</div></div>'
    );
    const previousDocument = globalThis.document;
    globalThis.document = dom.window.document;
    t.after(() => {
        globalThis.document = previousDocument;
        dom.window.close();
    });
    const root = document.getElementById('modal');
    const content = document.getElementById('content');
    const modal = new Modal(root, options);
    modal.show();
    const mouse = (el, type, detail = 1) =>
        el.dispatchEvent(
            new dom.window.MouseEvent(type, { bubbles: true, detail })
        );
    return { root, content, modal, mouse };
}

test('dragging from dialog content to the background keeps it open', (t) => {
    const { root, content, modal, mouse } = setup(t);
    mouse(content, 'mousedown');
    mouse(root, 'mouseup');
    mouse(root, 'click');
    assert.equal(modal.isVisible(), true);
});

test('a normal background click still closes the modal after a drag', (t) => {
    const { root, content, modal, mouse } = setup(t);
    mouse(content, 'mousedown');
    mouse(root, 'click');
    mouse(root, 'mousedown');
    mouse(root, 'mouseup');
    mouse(root, 'click');
    assert.equal(modal.isHidden(), true);
    modal.show();
    mouse(root, 'mousedown');
    mouse(root, 'click');
    assert.equal(modal.isHidden(), true);
});

test('programmatic background clicks still work', (t) => {
    const { root, content, modal, mouse } = setup(t);
    mouse(content, 'mousedown');
    root.click();
    assert.equal(modal.isHidden(), true);
});

test('static backdrops do not close from a background click', (t) => {
    const { root, modal, mouse } = setup(t, { backdrop: 'static' });
    mouse(root, 'mousedown');
    mouse(root, 'click');
    assert.equal(modal.isVisible(), true);
});
