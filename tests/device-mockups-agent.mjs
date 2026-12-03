import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';

// Test the real bundled SDK and its snapshot, including the simulation's
// cleanup. Geometry is supplied because jsdom does not implement layout.
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const bundle = await read('static/docs-ui-sdk.min.js');
const source = await read('content/components/device-mockups.md');
const examples = new Map(
    Array.from(
        source.matchAll(
            /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
        ),
        ([, attrs, markup]) => [
            attrs.match(/agentic="device-mockups\/([^"]+)"/)[1],
            markup.trim(),
        ]
    )
);
assert.equal(examples.size, 8);
const turn = () => new Promise((resolve) => setTimeout(resolve, 10));

async function fixture(name, { dark = false } = {}) {
    const errors = [];
    const console = new VirtualConsole();
    console.on('jsdomError', (error) => errors.push(error.message));
    const markup = await read(`assets/agentic/device-mockups/${name}.html`);
    const dom = new JSDOM(
        `<html${dark ? ' class="dark"' : ''}><head><style>
            .hidden { display: none; }
            .dark .dark\\:block { display: block; }
            .dark .dark\\:hidden { display: none; }
        </style></head><body><div id="exampleWrapper" data-agentic-component="device-mockups">${markup}</div></body></html>`,
        {
            runScripts: 'outside-only',
            pretendToBeVisual: true,
            url: 'http://localhost/docs/components/device-mockups/',
            virtualConsole: console,
        }
    );
    const { window } = dom;
    const { document } = window;
    const script = document.createElement('script');
    script.src = 'http://localhost/docs/runtime.js';
    Object.defineProperty(document, 'currentScript', {
        value: script,
        configurable: true,
    });
    window.matchMedia = () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
    });
    window.ResizeObserver = class {
        observe() {}
        disconnect() {}
    };
    const visible = (el) =>
        !el.closest('[hidden]') &&
        window.getComputedStyle(el).display !== 'none';
    const selected = [];
    window.HTMLElement.prototype.getBoundingClientRect = function () {
        if (!visible(this)) return new window.DOMRect();
        if (this.matches('flowbite-device-mockup, img')) {
            // A geometry read while the overlay is visible records selection.
            if (document.querySelector('.docs-agent-highlight:not([hidden])'))
                selected.push(this);
            return this.matches('img')
                ? new window.DOMRect(64, 64, 272, 572)
                : new window.DOMRect(50, 50, 300, 600);
        }
        return new window.DOMRect(0, 0, 80, 20);
    };
    window.HTMLElement.prototype.getClientRects = function () {
        return visible(this) ? [this.getBoundingClientRect()] : [];
    };
    Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
        configurable: true,
        get() {
            return visible(this) ? this.parentElement : null;
        },
    });
    const timeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, delay, ...args) =>
        timeout(fn, Math.min(delay || 0, 10), ...args);
    window.eval(bundle);
    await turn();
    const root = document.querySelector('flowbite-device-mockup');
    const agent = window.FlowbiteUISDK.createAgent();
    return {
        window,
        document,
        root,
        agent,
        selected,
        errors,
        close: () => window.close(),
    };
}

for (const name of examples.keys()) {
    test(`${name}: original frame and images are preserved and the real SDK reads the description`, async () => {
        const view = await fixture(name);
        try {
            const vanilla = JSDOM.fragment(examples.get(name));
            const converted = view.root.cloneNode(true);
            converted
                .querySelector('flowbite-device-mockup-description')
                .remove();
            converted
                .querySelectorAll('img')
                .forEach((image) => image.setAttribute('alt', ''));
            assert.deepEqual(
                Array.from(converted.children, (child) =>
                    child.outerHTML.replace(/>\s+</g, '><')
                ),
                Array.from(vanilla.children, (child) =>
                    child.outerHTML.replace(/>\s+</g, '><')
                )
            );
            assert.equal(view.root.getAttribute('role'), 'figure');
            const entries = await view.agent.snapshot();
            assert.equal(entries.length, 1);
            const [entry] = entries;
            assert.equal(entry.component, 'flowbite-device-mockup');
            assert.equal(entry.label, view.root.getAttribute('aria-label'));
            assert.ok(
                entry.text.includes(
                    view.root
                        .querySelector('flowbite-device-mockup-description')
                        .textContent.trim()
                )
            );
            assert.equal(entry.actions.length, 0);
            const result = await view.agent.query({
                kind: 'flowbite-device-mockup',
            });
            assert.equal(result[0].ref, entry.ref);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });

    for (const dark of [false, true]) {
        test(`${name}: ${
            dark ? 'dark' : 'light'
        } preview selects the visible screen and cleans up without changing the mockup`, async () => {
            const view = await fixture(name, { dark });
            try {
                await view.agent.snapshot();
                const before = view.root.outerHTML;
                const focused = view.document.activeElement;
                let clicks = 0;
                view.root.addEventListener('click', () => clicks++);
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                assert.ok(view.selected.includes(view.root));
                const images = Array.from(view.root.querySelectorAll('img'));
                assert.ok(view.selected.includes(images[dark ? 1 : 0]));
                assert.ok(!view.selected.includes(images[dark ? 0 : 1]));
                assert.equal(view.root.outerHTML, before);
                assert.equal(view.document.activeElement, focused);
                assert.equal(clicks, 0);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
                assert.deepEqual(view.errors, []);
            } finally {
                view.close();
            }
        });
    }
}

test('stopping and restarting a preview removes the overlay and preserves the content', async () => {
    const view = await fixture('laptop');
    try {
        await view.agent.snapshot();
        const before = view.root.outerHTML;
        const controller = new view.window.AbortController();
        const running = view.window.simulateAgent(controller.signal);
        await turn();
        assert.ok(
            view.document.querySelector('.docs-agent-highlight:not([hidden])')
        );
        controller.abort();
        await running;
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.equal(view.root.outerHTML, before);
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(view.root.outerHTML, before);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('an already stopped preview creates no overlay', async () => {
    const view = await fixture('default');
    try {
        const controller = new view.window.AbortController();
        controller.abort();
        await view.window.simulateAgent(controller.signal);
        assert.equal(view.selected.length, 0);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});
