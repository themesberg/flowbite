import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const source = await readFile(
    new URL('../src/docs-carousel-preview-state.js', import.meta.url),
    'utf8'
);
const { captureCarouselPreview, prepareCarouselPreview } = await import(
    `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
);

class Element {
    constructor(attrs = {}) {
        this.attrs = attrs;
    }
    getAttribute(name) {
        return this.attrs[name] ?? null;
    }
    setAttribute(name, value) {
        this.attrs[name] = value;
    }
    toggleAttribute(name, value) {
        if (value) this.attrs[name] = '';
        else delete this.attrs[name];
    }
}
const documentWith = (sdk, native) => ({
    querySelector: (selector) => (selector === 'ui-carousel' ? sdk : native),
});

for (const playing of [true, false]) {
    test(`vanilla to SDK keeps the current slide and autoplay ${playing}`, () => {
        let cycling = playing;
        const root = new Element({
            'data-carousel': playing ? 'slide' : 'static',
        });
        root.id = 'default-carousel';
        const instance = {
            getActiveItem: () => ({ position: 3 }),
            pause: () => (cycling = false),
            cycle: () => (cycling = true),
        };
        const state = captureCarouselPreview({
            contentDocument: documentWith(null, root),
            contentWindow: {
                FlowbiteInstances: {
                    getInstance: (component, id) => {
                        assert.equal(component, 'Carousel');
                        assert.equal(id, root.id);
                        return instance;
                    },
                },
            },
        });
        assert.equal(cycling, false, 'old slideshow pauses during loading');
        const target = new Element({
            'default-page': '1',
            'default-playing': '',
        });
        prepareCarouselPreview(documentWith(target), state);
        assert.equal(target.getAttribute('default-page'), '4');
        assert.equal(target.getAttribute('default-playing') !== null, playing);
        state.resume();
        assert.equal(
            cycling,
            playing,
            'failed or canceled loads resume the old state'
        );
    });

    test(`SDK to vanilla keeps the selected slide and autoplay ${playing}`, () => {
        let cycling = playing;
        const sdk = {
            api: {
                getPage: () => 5,
                isPlaying: () => cycling,
                pause: () => (cycling = false),
                setPlaying: (value) => (cycling = value),
            },
        };
        const state = captureCarouselPreview({
            contentDocument: documentWith(sdk),
        });
        assert.equal(cycling, false);
        const target = new Element({ 'data-carousel': 'slide' });
        const items = Array.from(
            { length: 5 },
            (_, i) =>
                new Element({ 'data-carousel-item': i === 1 ? 'active' : '' })
        );
        target.querySelectorAll = () => items;
        prepareCarouselPreview(documentWith(null, target), state);
        assert.deepEqual(
            items.map((item) => item.getAttribute('data-carousel-item')),
            ['', '', '', '', 'active']
        );
        assert.equal(
            target.getAttribute('data-carousel'),
            playing ? 'slide' : 'static'
        );
        state.resume();
        assert.equal(cycling, playing);
    });
}

test('missing or unloaded carousels leave the source unchanged', () => {
    assert.equal(
        captureCarouselPreview({ contentDocument: documentWith(null, null) }),
        undefined
    );
    assert.equal(
        captureCarouselPreview({
            contentDocument: documentWith(null, {}),
            contentWindow: {},
        }),
        undefined
    );
    prepareCarouselPreview(documentWith(null, null), undefined);
});
