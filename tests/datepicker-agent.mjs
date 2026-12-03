import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import test from 'node:test';
import { JSDOM, VirtualConsole } from 'jsdom';

// Exercise the actual browser bundles and calendar DOM, not replacement
// datepicker state machines. Build the JS bundles before running this file.
const require = createRequire(import.meta.url);
const read = (file) => readFile(new URL(`../${file}`, import.meta.url), 'utf8');
const vanillaBundle = await read('static/flowbite.min.js');
const agentBundle = await read('static/docs-ui-sdk.min.js');
const source = await read('content/components/datepicker.md');
const examples = new Map(
    Array.from(
        source.matchAll(
            /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
        ),
        ([, attrs, markup]) => [
            attrs.match(/agentic="datepicker\/([^"]+)"/)[1],
            markup.trim(),
        ]
    )
);
const plain = (value) => JSON.parse(JSON.stringify(value));
const turn = () => new Promise((resolve) => setTimeout(resolve, 10));

async function fixture(name, agentic = true) {
    const errors = [];
    const console = new VirtualConsole();
    console.on('jsdomError', (error) => errors.push(error.message));
    const markup = agentic
        ? await read(`assets/agentic/datepicker/${name}.html`)
        : examples.get(name);
    const dom = new JSDOM(
        `<div id="exampleWrapper" data-agentic-component="datepicker">${markup}</div>`,
        {
            runScripts: 'outside-only',
            pretendToBeVisual: true,
            url: 'http://localhost/docs/components/datepicker/',
            virtualConsole: console,
        }
    );
    const window = dom.window,
        document = window.document;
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
    // jsdom has no layout engine. Give visible controls geometry for the SDK's
    // visibility checks; markup and native event behavior remain untouched.
    const visible = (el) =>
        !el.closest('[hidden], .hidden') && el.style.display !== 'none';
    window.HTMLElement.prototype.getBoundingClientRect = function () {
        if (this.classList.contains('contents')) return new window.DOMRect();
        return new window.DOMRect(40, 50, 240, 40);
    };
    window.HTMLElement.prototype.getClientRects = function () {
        if (this.classList.contains('contents')) return [];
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
    window.eval(agentic ? agentBundle : vanillaBundle);
    await turn();
    window.initDatepickers();
    const root = document.querySelector('flowbite-datepicker, ui-input');
    const agent = agentic ? window.FlowbiteUISDK.createAgent() : null;
    if (agent) await agent.snapshot();
    const calendars = Array.from(
        document.querySelectorAll(
            '[datepicker], [inline-datepicker], [date-rangepicker]'
        ),
        (el) => el.rangepicker?.datepickers || [el.datepicker]
    ).flat();
    return {
        window,
        document,
        root,
        agent,
        calendars,
        errors,
        close: () => window.close(),
    };
}

for (const name of examples.keys()) {
    test(`${name}: agent preview retains the original inputs and calendar markup`, async () => {
        const native = await fixture(name, false),
            agentic = await fixture(name);
        try {
            assert.deepEqual(agentic.errors, []);
            const fields = (view) =>
                Array.from(
                    view.document.querySelectorAll('input'),
                    (input) => ({
                        id: input.id,
                        type: input.type,
                        class: input.className.split(/\s+/).sort().join(' '),
                        placeholder: input.placeholder,
                    })
                );
            assert.deepEqual(fields(agentic), fields(native));
            assert.deepEqual(
                agentic.calendars.map(
                    (calendar) =>
                        calendar.pickerElement.querySelector(
                            '.datepicker-picker'
                        ).outerHTML
                ),
                native.calendars.map(
                    (calendar) =>
                        calendar.pickerElement.querySelector(
                            '.datepicker-picker'
                        ).outerHTML
                )
            );
            const snapshot = await agentic.agent.snapshot();
            if (name !== 'time') {
                assert.equal(
                    agentic.root.firstElementChild.getAttribute('aria-label'),
                    agentic.root.getAttribute('aria-label')
                );
            }
            assert.ok(
                snapshot.some(
                    (item) =>
                        item.component ===
                        (name === 'time' ? 'input' : 'flowbite-datepicker')
                )
            );
        } finally {
            native.close();
            agentic.close();
        }
    });
    test(`${name}: simulation selects a value and restores the original calendar`, async () => {
        const view = await fixture(name);
        try {
            const before = plain(view.root.api.getValue());
            const fields = Array.from(
                view.document.querySelectorAll('input'),
                (input) => input.value
            );
            const states = view.calendars.map((calendar) => [
                calendar.active,
                calendar.picker.viewDate,
                calendar.picker.currentView.id,
            ]);
            const changes = [];
            view.root.addEventListener('valuechange', (event) =>
                changes.push(plain(event.detail))
            );
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.ok(
                changes.some((change) => change.source === 'agent'),
                name
            );
            assert.deepEqual(plain(view.root.api.getValue()), before);
            assert.deepEqual(
                Array.from(
                    view.document.querySelectorAll('input'),
                    (input) => input.value
                ),
                fields
            );
            assert.deepEqual(
                view.calendars.map((calendar) => [
                    calendar.active,
                    calendar.picker.viewDate,
                    calendar.picker.currentView.id,
                ]),
                states
            );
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

test('range actions fill both original fields and can open the end calendar', async () => {
    const view = await fixture('range');
    try {
        const [entry] = (await view.agent.snapshot()).filter(
            (item) => item.component === 'flowbite-datepicker'
        );
        const result = await view.agent.act({
            steps: [
                {
                    ref: entry.ref,
                    action: 'setValue',
                    args: [['2026-12-10', '2026-12-15']],
                },
                { ref: entry.ref, action: 'setOpen', args: [true, 1] },
            ],
        });
        assert.equal(result.ok, true);
        assert.deepEqual(
            Array.from(
                view.document.querySelectorAll('input'),
                (input) => input.value
            ),
            ['12/10/2026', '12/15/2026']
        );
        assert.equal(view.calendars[1].active, true);
        assert.equal(view.calendars[0].active, false);
        view.root.api.clear();
        assert.deepEqual(plain(view.root.api.getValue()), [null, null]);
    } finally {
        view.close();
    }
});

test('date limits, invalid dates, and disabled inputs reject agent changes', async () => {
    const view = await fixture('limits');
    try {
        view.root.api.setValue('2024-06-10');
        for (const value of [
            '2024-06-01',
            '2025-05-06',
            '2024-02-30',
            '12/10/2024',
        ])
            assert.throws(() => view.root.api.setValue(value));
        assert.equal(view.root.api.getValue(), '2024-06-10');
        const input = view.document.querySelector('input');
        input.readOnly = true;
        assert.throws(
            () => view.root.api.setValue('2024-06-15'),
            /not editable/
        );
        input.readOnly = false;
        input.disabled = true;
        assert.throws(() => view.root.api.setOpen(true), /not editable/);
    } finally {
        view.close();
    }
});

test('canceling an agent value change leaves the native calendar unchanged', async () => {
    const view = await fixture('default');
    try {
        view.root.addEventListener('valuechange', (event) =>
            event.preventDefault()
        );
        view.root.api.setValue('2026-12-15');
        assert.equal(view.calendars[0].getDate(), undefined);
        assert.equal(view.document.querySelector('input').value, '');
    } finally {
        view.close();
    }
});

test('stopping a simulation restores the date, month, focus, and popup', async () => {
    const view = await fixture('default');
    try {
        view.root.api.setValue('2026-12-05');
        const input = view.document.querySelector('input');
        input.focus();
        const controller = new view.window.AbortController();
        view.root.addEventListener('valuechange', (event) => {
            if (event.detail.source === 'agent')
                view.window.setTimeout(() => controller.abort(), 0);
        });
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(controller.signal.aborted, true);
        assert.equal(view.root.api.getValue(), '2026-12-05');
        assert.equal(view.root.api.getMonth(), '2026-12');
        assert.equal(view.root.api.isOpen(), true);
        assert.equal(view.document.activeElement, input);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});

test('native month/year navigation, keyboard selection, Today, and Clear still work', async () => {
    const view = await fixture('actions', false);
    try {
        const calendar = view.calendars[0],
            input = view.document.querySelector('input');
        calendar.setDate('12/15/2026');
        calendar.show();
        input.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'ArrowRight',
                bubbles: true,
            })
        );
        input.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Enter',
                bubbles: true,
            })
        );
        assert.equal(calendar.getDate('yyyy-mm-dd'), '2026-12-16');
        calendar.pickerElement.querySelector('.view-switch').click();
        assert.equal(calendar.picker.currentView.id, 1);
        calendar.pickerElement.querySelector('.view-switch').click();
        assert.equal(calendar.picker.currentView.id, 2);
        calendar.pickerElement.querySelector('.today-btn').click();
        const today = new Date();
        assert.equal(
            calendar.getDate('yyyy-mm-dd'),
            `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(
                2,
                '0'
            )}-${String(today.getDate()).padStart(2, '0')}`
        );
        calendar.pickerElement.querySelector('.clear-btn').click();
        assert.equal(input.value, '');
        input.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(calendar.active, false);
    } finally {
        view.close();
    }
});

test('initializing again reuses one calendar and destroy removes it', async () => {
    const view = await fixture('default', false);
    try {
        const [first] = view.window.initDatepickers();
        const [second] = view.window.initDatepickers();
        assert.equal(first, second);
        assert.equal(view.document.querySelectorAll('.datepicker').length, 1);
        first.destroyAndRemoveInstance();
        assert.equal(view.document.querySelectorAll('.datepicker').length, 0);
        assert.equal(
            view.document.querySelector('input').datepicker,
            undefined
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('internal locales work and the npm package has no external datepicker dependency', async () => {
    const view = await fixture('default', false);
    try {
        const { ro } = require('../lib/cjs/components/datepicker/locales.js');
        const calendar = view.calendars[0];
        Object.assign(calendar.constructor.locales, ro);
        calendar.setOptions({ language: 'ro', format: 'dd/mm/yyyy' });
        calendar.setDate('15/12/2026');
        assert.equal(calendar.getDate('yyyy-mm-dd'), '2026-12-15');
        assert.match(calendar.pickerElement.textContent, /Decembrie/);
        const packageJson = JSON.parse(await read('package.json'));
        assert.equal(
            packageJson.dependencies['flowbite-datepicker'],
            undefined
        );
        assert.ok(packageJson.files.includes('LICENSE-datepicker'));
        assert.match(vanillaBundle, /Copyright \(c\) 2019 Hidenao Miyamoto/);
    } finally {
        view.close();
    }
});
