import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-agent-highlight.js', import.meta.url),
    'utf8'
);
const styles = await readFile(
    new URL('../src/docs.css', import.meta.url),
    'utf8'
);
const flush = () => new Promise((resolve) => setImmediate(resolve));
function fixture(supported = true) {
    const stack = [],
        events = new Map(),
        nodes = [];
    const focus = {};
    class Element {
        constructor() {
            this.style = {};
            this.dataset = {};
            this.attrs = {};
            this.children = [];
            this.isConnected = true;
            if (supported) {
                this.showPopover = () => {
                    this.open = true;
                    stack.push(this);
                };
                this.hidePopover = () => {
                    this.open = false;
                    stack.splice(stack.indexOf(this), 1);
                };
            }
        }
        setAttribute(name, value) {
            this.attrs[name] = value;
        }
        matches() {
            return Boolean(this.open);
        }
        append(child) {
            this.children.push(child);
        }
        remove() {
            this.isConnected = false;
        }
        getBoundingClientRect() {
            return {
                left: 40,
                top: 50,
                right: 80,
                bottom: 80,
                width: 40,
                height: 30,
            };
        }
    }
    const document = {
        activeElement: focus,
        createElement: () => {
            const el = new Element();
            nodes.push(el);
            return el;
        },
        body: { append() {} },
        documentElement: { clientWidth: 900, clientHeight: 500 },
        addEventListener: (name, fn, capture) => {
            assert.equal(capture, true);
            events.set(name, fn);
        },
        removeEventListener: (name) => events.delete(name),
    };
    const context = vm.createContext({
        document,
        queueMicrotask,
        window: { addEventListener() {}, removeEventListener() {} },
        requestAnimationFrame: () => 1,
        cancelAnimationFrame() {},
        getComputedStyle: () => ({ direction: 'ltr' }),
    });
    vm.runInContext(source.replace('export function', 'function'), context);
    const highlighter = context.createHighlighter();
    return {
        highlighter,
        stack,
        document,
        focus,
        overlay: nodes[0],
        target: new Element(),
        events,
        openPopup() {
            const popup = new Element();
            events.get('beforetoggle')?.({ target: popup, newState: 'open' });
            stack.push(popup);
            return popup;
        },
    };
}

test('selection appears above an existing top-layer calendar without taking focus', () => {
    const view = fixture();
    const popup = view.openPopup();
    view.highlighter.select(view.target, { cursorPlacement: 'bottom-right' });
    assert.deepEqual(view.stack, [popup, view.overlay]);
    assert.equal(view.overlay.attrs.popover, 'manual');
    assert.equal(view.overlay.attrs['aria-hidden'], 'true');
    assert.equal(view.overlay.style.left, '40px');
    assert.equal(view.document.activeElement, view.focus);
    view.highlighter.destroy();
    assert.deepEqual(view.stack, [popup]);
});

test('a newly opened popup cannot cover an existing selection', async () => {
    const view = fixture();
    view.highlighter.select(view.target);
    const popup = view.openPopup();
    await flush();
    assert.deepEqual(view.stack, [popup, view.overlay]);
    view.highlighter.select(view.target);
    assert.deepEqual(view.stack, [popup, view.overlay]);
    view.highlighter.clear();
    assert.deepEqual(view.stack, [popup]);
    view.openPopup();
    view.highlighter.destroy();
    await flush();
    assert.equal(view.stack.includes(view.overlay), false);
    assert.equal(view.events.size, 0);
});

test('browsers without the Popover API retain the ordinary overlay', () => {
    const view = fixture(false);
    view.highlighter.select(view.target);
    assert.equal(view.overlay.hidden, false);
    assert.equal(view.overlay.attrs.popover, undefined);
    assert.equal(view.overlay.style.width, '40px');
    view.highlighter.clear();
    assert.equal(view.overlay.hidden, true);
    view.highlighter.destroy();
});

test('popover defaults cannot center, clip or block the annotation', () => {
    const rule = styles.match(/\.docs-agent-highlight\s*\{([^}]+)\}/)[1];
    for (const style of [
        'inset: auto',
        'margin: 0',
        'padding: 0',
        'overflow: visible',
        'background: transparent',
        'pointer-events: none',
        'z-index: 2147483647',
    ])
        assert.ok(rule.includes(style), style);
    assert.match(
        styles,
        /\.docs-agent-highlight::backdrop\s*\{[^}]*pointer-events: none/s
    );
});
