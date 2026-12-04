import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';

const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const bundle = await read('static/docs-ui-sdk.min.js');
const source = await read('content/components/dropdowns.md');
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="dropdowns\/([^"]+)"/)[1],
    markup,
}));
const turn = () => new Promise((resolve) => setTimeout(resolve, 10));
const plain = (value) => JSON.parse(JSON.stringify(value));

async function fixture(name) {
    const errors = [];
    const console = new VirtualConsole();
    console.on('jsdomError', (error) => errors.push(error.message));
    const markup = await read(`assets/agentic/dropdowns/${name}.html`);
    const dom = new JSDOM(
        `<div id="exampleWrapper" data-agentic-component="dropdowns">${markup}</div>`,
        {
            runScripts: 'outside-only',
            pretendToBeVisual: true,
            url: 'http://localhost/docs/components/dropdowns/',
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
    window.scrollTo = () => {};
    const visible = (el) =>
        !el.closest('[hidden],.hidden') && el.style.display !== 'none';
    window.HTMLElement.prototype.getBoundingClientRect = function () {
        return new window.DOMRect(50, 50, 240, 40);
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
        timeout(fn, Math.min(delay || 0, 5), ...args);
    window.eval(bundle);
    await turn();
    const agent = window.FlowbiteUISDK.createAgent();
    await agent.snapshot();
    const roots = [...document.querySelectorAll('flowbite-dropdown')];
    const act = async (root, action, args = [], expected = true) => {
        const snapshot = await agent.snapshot();
        const entry = snapshot.find(
            (item) =>
                item.component === 'flowbite-dropdown' &&
                item.label === root.getAttribute('aria-label')
        );
        assert.ok(
            entry,
            `Dropdown in snapshot: ${root.getAttribute(
                'aria-label'
            )}. ${JSON.stringify(snapshot)}`
        );
        const result = await agent.act({
            steps: [{ ref: entry.ref, action, args }],
        });
        if (expected !== null)
            assert.equal(result.ok, expected, JSON.stringify(result));
        return result;
    };
    // Keep application links inside the test page, as the docs do.
    document.addEventListener('click', (event) => {
        if (event.target.closest('a')) event.preventDefault();
    });
    return {
        window,
        document,
        agent,
        roots,
        act,
        errors,
        close: () => window.close(),
    };
}

for (const { name, markup } of examples) {
    test(`${name}: preserves original classes and exposes real dropdown actions`, async () => {
        const f = await fixture(name);
        const original = new JSDOM(markup);
        try {
            assert.deepEqual(f.errors, []);
            const fields = (document) =>
                [...document.querySelectorAll('button,a,input,img')]
                    .filter((el) => !el.closest('.datepicker'))
                    .map((el) => ({
                        tag: el.localName,
                        id: el.id,
                        classes: [...new Set(el.className.split(/\s+/))]
                            .filter((name) => name !== 'datepicker-input')
                            .sort()
                            .join(' '),
                        type: el.type,
                    }));
            const before = fields(original.window.document),
                after = fields(f.document);
            assert.equal(after.length, before.length);
            // IDs are added where controls had none, without replacing their boxes.
            assert.deepEqual(
                after.map(({ id, ...el }) => el),
                before.map(({ id, ...el }) => el)
            );
            const nav = f.document.querySelector(
                '[data-dropdown-navigation-toggle]'
            );
            if (nav) nav.click();
            for (const root of f.roots) {
                const events = [];
                root.addEventListener('openchange', (event) =>
                    events.push(plain(event.detail))
                );
                await f.act(root, 'setOpen', [true]);
                assert.equal(root.api.isOpen(), true);
                assert.equal(
                    root.firstElementChild.getAttribute('aria-expanded'),
                    'true'
                );
                assert.ok(events.some((event) => event.source === 'agent'));
                const items = root.api.getItems();
                const snapshot = (await f.agent.snapshot()).find(
                    (entry) =>
                        entry.component === 'flowbite-dropdown' &&
                        entry.label === root.getAttribute('aria-label')
                );
                if (items.length)
                    assert.deepEqual(
                        plain(snapshot.items),
                        plain(
                            items.map((item) => ({
                                value: item.id,
                                label: item.label,
                            }))
                        )
                    );
                assert.deepEqual(
                    plain(snapshot.value),
                    plain(root.api.getValue())
                );
                const choice = items.find(
                    (item) => item.type === 'checkbox' || item.type === 'radio'
                );
                if (choice) {
                    await f.act(root, 'setChecked', [
                        choice.id,
                        !choice.checked,
                    ]);
                    assert.equal(
                        f.document.getElementById(choice.id).checked,
                        !choice.checked
                    );
                }
            }
            for (const root of f.roots.toReversed())
                await f.act(root, 'setOpen', [false]);
            assert.ok(f.roots.every((root) => !root.api.isOpen()));
            assert.deepEqual(f.errors, []);
        } finally {
            original.window.close();
            f.close();
        }
    });
}

test('actions and changes are cancelable; disabled and ambiguous items are rejected', async () => {
    const f = await fixture('default');
    try {
        const [root] = f.roots;
        const cancel = (e) => e.preventDefault();
        root.addEventListener('openchange', cancel);
        await f.act(root, 'setOpen', [true], false);
        assert.equal(root.api.isOpen(), false);
        root.removeEventListener('openchange', cancel);
        await f.act(root, 'setOpen', [true]);
        const item = root.api.getItems()[0];
        const events = [];
        root.addEventListener('action', (e) => {
            events.push(plain(e.detail));
            e.preventDefault();
        });
        await f.act(root, 'press', [item.label], null);
        assert.equal(root.api.isOpen(), true);
        assert.equal(events[0].source, 'agent');
        f.document
            .getElementById(item.id)
            .setAttribute('aria-disabled', 'true');
        assert.throws(() => root.api.press(item.id), /unavailable/);
        assert.throws(() => root.api.press('unknown item'), /unambiguous/);
    } finally {
        f.close();
    }
});

test('search filters users, selects a result, and restores state after simulation', async () => {
    const f = await fixture('search');
    try {
        const [root] = f.roots;
        await f.act(root, 'setOpen', [true]);
        await f.act(root, 'setText', ['search', 'Robert Gough']);
        const visible = [...root.querySelectorAll('ul>li')].filter(
            (row) => !row.hidden
        );
        assert.equal(visible.length, 1);
        assert.match(visible[0].textContent, /Robert Gough/);
        const choice = visible[0].querySelector('input');
        await f.act(root, 'setChecked', [choice.id, true]);
        const saved = plain(root.api.getValue());
        await f.window.simulateAgent(new f.window.AbortController().signal);
        assert.deepEqual(plain(root.api.getValue()), saved);
        assert.equal(root.api.isOpen(), true);
        assert.equal(
            [...root.querySelectorAll('ul>li')].filter((row) => !row.hidden)
                .length,
            1
        );
        assert.deepEqual(f.errors, []);
    } finally {
        f.close();
    }
});

test('native mouse, keyboard, radio grouping, and canceled field changes stay synchronized', async () => {
    const f = await fixture('radio');
    try {
        const [root] = f.roots;
        root.firstElementChild.click();
        assert.equal(root.api.isOpen(), true);
        const inputs = [...root.querySelectorAll('input')];
        inputs[0].click();
        assert.equal(root.api.getValue()[inputs[0].id], true);
        await f.act(root, 'setChecked', [inputs[1].id, true]);
        assert.equal(inputs[0].checked, false);
        assert.equal(inputs[1].checked, true);
        const previous = plain(root.api.getValue());
        root.addEventListener('valuechange', (e) => e.preventDefault());
        await f.act(root, 'setChecked', [inputs[0].id, true]);
        assert.deepEqual(plain(root.api.getValue()), previous);
        inputs[2].click();
        assert.deepEqual(plain(root.api.getValue()), previous);
        inputs[1].dispatchEvent(
            new f.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(root.api.isOpen(), false);
        assert.equal(f.document.activeElement, root.firstElementChild);
    } finally {
        f.close();
    }
});

test('ArrowUp opens at the last item; hover opens and closes using the configured delay', async () => {
    const f = await fixture('hover');
    try {
        const [root] = f.roots,
            trigger = root.firstElementChild;
        trigger.dispatchEvent(
            new f.window.KeyboardEvent('keydown', {
                key: 'ArrowUp',
                bubbles: true,
            })
        );
        assert.equal(root.api.isOpen(), true);
        assert.equal(
            f.document.activeElement,
            root.querySelector('li:last-child a')
        );
        root.api.setOpen(false);
        trigger.dispatchEvent(new f.window.MouseEvent('mouseenter'));
        await turn();
        assert.equal(root.api.isOpen(), true);
        trigger.dispatchEvent(new f.window.MouseEvent('mouseleave'));
        await turn();
        assert.equal(root.api.isOpen(), false);
        assert.deepEqual(f.errors, []);
    } finally {
        f.close();
    }
});
