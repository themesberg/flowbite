import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM } from 'jsdom';

// Run npm run build:lib before this test.
const require = createRequire(import.meta.url);
const { default: Carousel } = require('../lib/cjs/components/carousel/index.js');

function setup(t) {
    const dom = new JSDOM('<div id="carousel"><div></div><div></div><div></div></div>');
    const intervals = new Map();
    let nextId = 1;
    t.mock.method(dom.window, 'setInterval', (callback) => {
        const id = nextId++;
        intervals.set(id, callback);
        return id;
    });
    t.mock.method(globalThis, 'clearInterval', (id) => intervals.delete(id));
    const previousWindow = globalThis.window;
    globalThis.window = dom.window;
    t.after(() => {
        globalThis.window = previousWindow;
        dom.window.close();
    });
    const root = dom.window.document.getElementById('carousel');
    const items = [...root.children].map((el, position) => ({ el, position }));
    return { carousel: new Carousel(root, items), intervals };
}

test('repeated cycle calls keep a single timer that pause can cancel', (t) => {
    const { carousel, intervals } = setup(t);
    carousel.cycle();
    carousel.cycle();
    assert.equal(intervals.size, 1);
    [...intervals.values()][0]();
    assert.equal(carousel.getActiveItem().position, 1);
    assert.equal(intervals.size, 1);
    carousel.pause();
    assert.equal(intervals.size, 0);
});

test('manual navigation after pause does not restart cycling', (t) => {
    const { carousel, intervals } = setup(t);
    carousel.cycle();
    carousel.pause();
    carousel.next();
    assert.equal(carousel.getActiveItem().position, 1);
    assert.equal(intervals.size, 0);
    carousel.cycle();
    assert.equal(intervals.size, 1);
});

test('destroy stops cycling, including after repeated cycle calls', (t) => {
    const { carousel, intervals } = setup(t);
    carousel.cycle();
    carousel.cycle();
    carousel.destroy();
    assert.equal(intervals.size, 0);
    carousel.destroy();
    assert.equal(intervals.size, 0);
});
