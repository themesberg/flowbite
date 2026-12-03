import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-code-tabs.js', import.meta.url),
    'utf8'
);

class Element extends EventTarget {
    constructor(classes = []) {
        super();
        const values = new Set(classes);
        this.classList = {
            contains: (name) => values.has(name),
            remove: (name) => values.delete(name),
            toggle: (name, enabled) =>
                enabled ? values.add(name) : values.delete(name),
        };
        this.attributes = new Map();
    }
    setAttribute(name, value) {
        this.attributes.set(name, value);
    }
    getAttribute(name) {
        return this.attributes.get(name) ?? null;
    }
    hasAttribute(name) {
        return this.attributes.has(name);
    }
    click() {
        this.dispatchEvent(new Event('click'));
    }
}

function fixture({ html = 180, agentic = 2000 } = {}) {
    const card = new Element();
    const wrapper = new Element(['max-h-72']);
    const expand = new Element(['hidden']);
    const copy = new Element();
    const panels = {};
    const tabs = {};
    for (const [type, height] of Object.entries({
        html,
        javascript: 100,
        agentic,
    })) {
        panels[type] = new Element(type === 'html' ? [] : ['hidden']);
        panels[type].height = height;
        tabs[type] = new Element();
        tabs[type].setAttribute(`data-toggle-${type}-code`, '');
    }
    Object.defineProperties(wrapper, {
        scrollHeight: {
            get: () =>
                Object.values(panels).reduce(
                    (height, panel) =>
                        height +
                        (panel.classList.contains('hidden') ? 0 : panel.height),
                    0
                ),
        },
        clientHeight: {
            get: () =>
                wrapper.classList.contains('max-h-72')
                    ? Math.min(288, wrapper.scrollHeight)
                    : wrapper.scrollHeight,
        },
    });
    wrapper.querySelectorAll = () => Object.values(panels);
    card.querySelector = (selector) => {
        if (selector === '[data-code-wrapper]') return wrapper;
        if (selector === '[data-expand-code]') return expand;
        if (selector === '.copy-to-clipboard-button') return copy;
        for (const type of Object.keys(panels)) {
            if (selector === `[data-code-wrapper-${type}]`) return panels[type];
            if (selector === `[data-toggle-${type}-code]`) return tabs[type];
        }
        return null;
    };
    const observers = [];
    const context = vm.createContext({
        CustomEvent: class extends Event {
            constructor(type, options) {
                super(type);
                this.detail = options.detail;
            }
        },
        ResizeObserver: class {
            constructor(callback) {
                this.callback = callback;
                this.targets = new Set();
                observers.push(this);
            }
            observe(target) {
                this.targets.add(target);
            }
        },
    });
    vm.runInContext(source.replaceAll('export function', 'function'), context);
    context.initiateExpandCode(card);
    context.initiateCodeTabs(card);
    return {
        wrapper,
        expand,
        panels,
        tabs,
        select: (type) => context.selectCodeTab(card, type),
        // Model the browser notifying observers when a panel's natural height
        // changes, even when the collapsed wrapper's height stays fixed.
        resize: (target) => {
            observers
                .filter((observer) => observer.targets.has(target))
                .forEach((observer) => observer.callback());
        },
    };
}

test('switching from a short HTML example to long UI SDK code exposes Expand code', () => {
    const view = fixture();
    assert.ok(view.expand.classList.contains('hidden'));
    view.tabs.agentic.click();
    assert.ok(
        view.wrapper.classList.contains('max-h-72'),
        'keep the code collapsed'
    );
    assert.equal(view.expand.classList.contains('hidden'), false);
    view.expand.click();
    assert.equal(view.wrapper.clientHeight, view.wrapper.scrollHeight);
    assert.ok(view.expand.classList.contains('hidden'));
    assert.equal(view.expand.getAttribute('aria-expanded'), 'true');
    view.select('html');
    view.select('agentic');
    assert.equal(
        view.wrapper.classList.contains('max-h-72'),
        false,
        'remember expansion'
    );
});

test('late syntax highlighting exposes Expand code even if the wrapper height does not change', () => {
    const view = fixture({ agentic: 288 });
    view.tabs.agentic.click();
    assert.ok(view.expand.classList.contains('hidden'));
    assert.equal(view.wrapper.clientHeight, 288);
    view.panels.agentic.height = 2000;
    view.resize(view.panels.agentic);
    assert.equal(view.wrapper.clientHeight, 288);
    assert.equal(view.expand.classList.contains('hidden'), false);
});

test('only the selected, overflowing panel shows Expand code', () => {
    const view = fixture({ html: 270 });
    assert.ok(
        view.expand.classList.contains('hidden'),
        'a tall snippet that fits needs no button'
    );
    view.tabs.agentic.click();
    assert.equal(view.expand.classList.contains('hidden'), false);
    view.select('html');
    assert.ok(view.expand.classList.contains('hidden'));
    view.panels.agentic.height = 3000;
    view.resize(view.panels.agentic);
    assert.ok(
        view.expand.classList.contains('hidden'),
        'hidden panels cannot reveal the button'
    );
    view.panels.html.height = 340;
    view.resize(view.panels.html);
    assert.equal(view.expand.classList.contains('hidden'), false);
    view.panels.html.height = 270;
    view.resize(view.wrapper);
    assert.ok(view.expand.classList.contains('hidden'));
});
