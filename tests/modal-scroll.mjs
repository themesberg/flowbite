import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';

// Run npm run build:lib before this test.
const require = createRequire(import.meta.url);
const { default: Modal } = require('../lib/cjs/components/modal/index.js');

test('reopening a modal starts at the top before onShow runs', (t) => {
    const dom = new JSDOM('<div id="modal"></div>');
    const previousDocument = globalThis.document;
    globalThis.document = dom.window.document;
    t.after(() => {
        globalThis.document = previousDocument;
        dom.window.close();
    });
    const root = document.getElementById('modal');
    const positions = [];
    const modal = new Modal(root, {
        onShow: () => positions.push(root.scrollTop),
    });
    modal.show();
    root.scrollTop = 500;
    modal.show();
    assert.equal(
        root.scrollTop,
        500,
        'showing an already visible modal should keep its position'
    );
    modal.hide();
    modal.show();
    assert.equal(root.scrollTop, 0);
    assert.deepEqual(positions, [0, 0]);
});
