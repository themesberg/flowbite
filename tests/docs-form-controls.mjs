import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join, resolve } from 'node:path';

const root = resolve(new URL('../_gh_pages/', import.meta.url).pathname);
const server = createServer(async (request, response) => {
    const pathname = new URL(request.url, 'http://localhost').pathname;
    const path = resolve(root, '.' + pathname.replace(/^\/docs/, ''));
    if (!path.startsWith(root + '/')) {
        response.writeHead(404).end();
        return;
    }
    const file = path.endsWith('/') ? path + 'index.html' : path;
    try {
        let body = await readFile(
            pathname.endsWith('/') ? join(path, 'index.html') : file
        );
        if (file.endsWith('.html') || pathname.endsWith('/')) {
            body = Buffer.from(
                body
                    .toString()
                    .replaceAll('https://flowbite.com/docs', origin + '/docs')
            );
        }
        const types = {
            '.html': 'text/html',
            '.js': 'text/javascript',
            '.css': 'text/css',
        };
        response.setHeader(
            'Content-Type',
            types[extname(file)] ||
                (pathname.endsWith('/')
                    ? 'text/html'
                    : 'application/octet-stream')
        );
        response.end(body);
    } catch {
        response.writeHead(404).end();
    }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), 'flowbite-form-controls-test-'));
const chrome = spawn(
    process.env.CHROME_BIN ||
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    [
        '--headless=new',
        '--remote-debugging-port=0',
        `--user-data-dir=${profile}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-background-networking',
        'about:blank',
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] }
);
let socket;
let send;
try {
    const endpoint = await new Promise((done, fail) => {
        let output = '';
        const timer = setTimeout(
            () => fail(new Error('Chrome did not start')),
            15000
        );
        chrome.stderr.on('data', (data) => {
            output += data;
            const match = output.match(/DevTools listening on (ws:\/\/\S+)/);
            if (match) {
                clearTimeout(timer);
                done(match[1]);
            }
        });
        chrome.once('error', fail);
        chrome.once('exit', (code) => {
            clearTimeout(timer);
            fail(new Error(`Chrome exited: ${code}\n${output}`));
        });
    });
    socket = new WebSocket(endpoint);
    await new Promise((done, fail) => {
        socket.onopen = done;
        socket.onerror = fail;
    });
    const pending = new Map();
    const errors = [];
    let sequence = 0;
    socket.onmessage = ({ data }) => {
        const message = JSON.parse(data);
        if (pending.has(message.id)) {
            const [done, fail, timer] = pending.get(message.id);
            clearTimeout(timer);
            pending.delete(message.id);
            if (message.error) fail(new Error(JSON.stringify(message.error)));
            else done(message.result);
        }
        if (message.method === 'Runtime.exceptionThrown')
            errors.push(message.params.exceptionDetails);
        if (
            message.method === 'Runtime.consoleAPICalled' &&
            message.params.type === 'error'
        ) {
            errors.push(
                message.params.args.map((arg) => arg.value ?? arg.description)
            );
        }
    };
    send = (method, params = {}, sessionId) =>
        new Promise((done, fail) => {
            const id = ++sequence;
            pending.set(id, [
                done,
                fail,
                setTimeout(
                    () => fail(new Error(`Timed out: ${method}`)),
                    45000
                ),
            ]);
            socket.send(
                JSON.stringify({
                    id,
                    method,
                    params,
                    ...(sessionId ? { sessionId } : {}),
                })
            );
        });
    const { targetId } = await send('Target.createTarget', {
        url: 'about:blank',
    });
    const { sessionId } = await send('Target.attachToTarget', {
        targetId,
        flatten: true,
    });
    const call = (method, params) => send(method, params, sessionId);
    const evaluate = async (fn, ...args) => {
        const result = await call('Runtime.evaluate', {
            expression: `(${fn})(${args
                .map((arg) => JSON.stringify(arg))
                .join(',')})`,
            awaitPromise: true,
            returnByValue: true,
        });
        if (result.exceptionDetails)
            throw new Error(
                JSON.stringify({ failure: result.exceptionDetails, errors })
            );
        return result.result.value;
    };
    await call('Page.enable');
    await call('Page.bringToFront');
    await call('Runtime.enable');
    await call('Network.enable');
    await call('Network.setBlockedURLs', {
        urls: ['https://*', 'http://cdn.carbonads.com/*'],
    });
    await call('Page.addScriptToEvaluateOnNewDocument', {
        source: `
        globalThis.__UI_SDK_STRICT__ = true;
        const fetchOriginal = window.fetch;
        window.fetch = (url, options) => String(url).startsWith('https://api.github.com/repos/themesberg/flowbite')
            ? Promise.resolve(new Response(JSON.stringify({stargazers_count:9500}), {headers:{'Content-Type':'application/json'}}))
            : fetchOriginal(url, options);
    `,
    });

    const pages = [
        'file-input',
        'search-input',
        'number-input',
        'phone-input',
        'select',
        'textarea',
        'timepicker',
        'checkbox',
        'radio',
        'toggle',
        'range',
        'floating-label',
    ];
    const counts = [6, 6, 13, 7, 7, 4, 10, 13, 11, 9, 6, 6];
    for (const [index, slug] of pages.entries()) {
        if (
            process.env.FORM_PAGES &&
            !process.env.FORM_PAGES.split(',').includes(slug)
        )
            continue;
        await call('Emulation.setDeviceMetricsOverride', {
            width: Number(process.env.FORM_WIDTH || 1920),
            height: 1000,
            deviceScaleFactor: 1,
            mobile: false,
        });
        await call('Page.navigate', {
            url: origin + '/docs/forms/' + slug + '/',
        });
        console.log(
            await evaluate(
                async (slug, count) => {
                    const delay = (ms) =>
                        new Promise((resolve) => setTimeout(resolve, ms));
                    const assert = (ok, message) => {
                        if (!ok) throw new Error(slug + ': ' + message);
                    };
                    const until = async (test, label) => {
                        const start = Date.now();
                        while (!test()) {
                            if (Date.now() - start > 30000)
                                throw new Error(slug + ': Timed out ' + label);
                            await delay(30);
                        }
                    };
                    await until(
                        () =>
                            document
                                .querySelector('[data-toggle-html-code]')
                                ?.classList.contains('!bg-neutral-tertiary'),
                        'page ready'
                    );
                    const cards = [
                        ...document.querySelectorAll('.code-example'),
                    ];
                    assert(cards.length === count, 'example count');
                    const frame = (card) => card.querySelector('.iframe-code'),
                        page = (card) => frame(card).contentDocument;
                    await until(
                        () =>
                            cards.every(
                                (card) =>
                                    page(card)?.readyState === 'complete' &&
                                    frame(card).clientHeight > 70
                            ),
                        'native frames'
                    );
                    await delay(500);
                    const appearance = (doc) =>
                        [
                            ...doc.querySelectorAll(
                                'input,textarea,select,button,label'
                            ),
                        ]
                            .filter((el) => !el.closest('.datepicker-picker'))
                            .map((el) => {
                                const style =
                                    doc.defaultView.getComputedStyle(el);
                                return [
                                    el.localName,
                                    style.color,
                                    style.backgroundColor,
                                    style.borderColor,
                                    style.padding,
                                    style.font,
                                    style.borderRadius,
                                    style.width,
                                    style.height,
                                ];
                            });
                    // Compare CSS of the same visible controls with all menus closed.
                    const closeNative = (doc) => {
                        const instances = doc.defaultView.FlowbiteInstances;
                        ['Dropdown', 'Modal', 'Drawer'].forEach((kind) =>
                            Object.values(
                                instances?.getInstances(kind) || {}
                            ).forEach((item) => item.hide())
                        );
                        Object.values(
                            instances?.getInstances('Collapse') || {}
                        ).forEach((item) => item.collapse());
                    };
                    cards.forEach((card) => closeNative(page(card)));
                    await delay(100);
                    const native = cards.map((card) => appearance(page(card)));
                    cards.forEach((card) =>
                        card.querySelector('[data-toggle-agentic-code]').click()
                    );
                    await until(
                        () =>
                            cards.every(
                                (card) =>
                                    frame(card).contentWindow.simulateAgent &&
                                    !card.querySelector(
                                        '.docs-agent-preview-pending'
                                    )
                            ),
                        'SDK frames'
                    );
                    await delay(500);
                    const compare = (one, two, i) =>
                        assert(
                            JSON.stringify(one) === JSON.stringify(two),
                            'Native styles ' +
                                i +
                                ': ' +
                                JSON.stringify({
                                    native: one.filter(
                                        (el, i) =>
                                            JSON.stringify(el) !==
                                            JSON.stringify(two[i])
                                    ),
                                    sdk: two.filter(
                                        (el, i) =>
                                            JSON.stringify(el) !==
                                            JSON.stringify(one[i])
                                    ),
                                })
                        );
                    cards.forEach((card, i) => {
                        compare(native[i], appearance(page(card)), i);
                        assert(
                            !card.classList.contains('code-expanded'),
                            'code expanded ' + i
                        );
                    });
                    if (slug === 'file-input') {
                        const card = cards.find((card) =>
                            page(card).querySelector('input[multiple]')
                        );
                        const doc = page(card),
                            view = doc.defaultView,
                            input = doc.querySelector('input[multiple]');
                        const transfer = new view.DataTransfer();
                        transfer.items.add(
                            new view.File(['hello'], 'notes.txt', {
                                type: 'text/plain',
                            })
                        );
                        input.files = transfer.files;
                        input.dispatchEvent(
                            new view.Event('change', { bubbles: true })
                        );
                        const root = doc.querySelector('flowbite-form'),
                            agent = view.FlowbiteUISDK.createAgent();
                        const [entry] = await agent.query({
                            kind: 'flowbite-form',
                        });
                        assert(
                            entry.value[input.id].currentValue[0].name ===
                                'notes.txt',
                            'native file metadata'
                        );
                        const cancel = (event) => event.preventDefault();
                        root.addEventListener('valuechange', cancel);
                        await agent.act({
                            steps: [
                                {
                                    ref: entry.ref,
                                    action: 'clearFiles',
                                    args: [input.id],
                                },
                            ],
                        });
                        assert(
                            input.files.length === 1,
                            'file clearing cancellation'
                        );
                        root.removeEventListener('valuechange', cancel);
                        window.clearSelectedFiles = async () => {
                            const result = await agent.act({
                                steps: [
                                    {
                                        ref: entry.ref,
                                        action: 'clearFiles',
                                        args: [input.id],
                                    },
                                ],
                            });
                            assert(
                                result.ok && input.files.length === 0,
                                'clear selected files'
                            );
                        };
                    }
                    const heights = cards.map(
                        (card) => frame(card).clientHeight
                    );
                    const state = (doc) =>
                        [...doc.querySelectorAll('input,textarea,select')].map(
                            (el) => [
                                el.value,
                                el.checked,
                                el.options &&
                                    [...el.options].map((opt) => opt.selected),
                            ]
                        );
                    const saved = cards.map((card) => state(page(card)));
                    const actions = [],
                        values = [],
                        badHeights = [],
                        badOverlay = [];
                    cards.forEach((card, i) => {
                        const doc = page(card),
                            view = doc.defaultView,
                            timeout = view.setTimeout.bind(view);
                        view.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 50), ...args);
                        doc.querySelector('flowbite-form').addEventListener(
                            'action',
                            (event) => actions.push([i, event.detail])
                        );
                        doc.querySelector('flowbite-form').addEventListener(
                            'valuechange',
                            (event) => values.push([i, event.detail])
                        );
                        card.querySelector('.toggle-agents').click();
                    });
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, i) => {
                                if (
                                    Math.abs(
                                        frame(card).clientHeight - heights[i]
                                    ) > 1
                                )
                                    badHeights.push(i);
                                const doc = page(card),
                                    overlay = doc.querySelector(
                                        '.docs-agent-highlight:not([hidden])'
                                    );
                                for (const trigger of doc.querySelectorAll(
                                    '[data-form-dropdown-toggle]'
                                )) {
                                    const panel = doc.getElementById(
                                        trigger.dataset.formDropdownToggle
                                    );
                                    if (panel.classList.contains('hidden'))
                                        continue;
                                    const box = panel.getBoundingClientRect();
                                    if (
                                        box.bottom >
                                        frame(card).clientHeight - 30
                                    )
                                        badOverlay.push([
                                            i,
                                            'menu',
                                            box.bottom,
                                            frame(card).clientHeight,
                                        ]);
                                }
                                for (const el of doc.querySelectorAll(
                                    '.datepicker-dropdown.active'
                                )) {
                                    const box = el.getBoundingClientRect();
                                    if (
                                        box.bottom >
                                        frame(card).clientHeight - 30
                                    )
                                        badOverlay.push([
                                            i,
                                            'calendar',
                                            box.bottom,
                                            frame(card).clientHeight,
                                        ]);
                                }
                                if (overlay) {
                                    const r = overlay.getBoundingClientRect();
                                    if (
                                        r.bottom >
                                            frame(card).clientHeight + 1 ||
                                        r.top < 0
                                    )
                                        badOverlay.push([
                                            i,
                                            r.top,
                                            r.bottom,
                                            frame(card).clientHeight,
                                        ]);
                                }
                            }),
                        10
                    );
                    await until(
                        () =>
                            cards.every(
                                (card) =>
                                    card
                                        .querySelector('.toggle-agents')
                                        .getAttribute('aria-pressed') ===
                                    'false'
                            ),
                        'simulations'
                    );
                    clearInterval(monitor);
                    assert(
                        !badHeights.length,
                        'height changed ' + badHeights.join(',')
                    );
                    assert(
                        !badOverlay.length,
                        'highlight clipped ' +
                            JSON.stringify(badOverlay.slice(0, 5))
                    );
                    cards.forEach((card, i) => {
                        assert(
                            JSON.stringify(state(page(card))) ===
                                JSON.stringify(saved[i]),
                            'state restoration ' + i
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'overlay cleanup ' + i
                        );
                        const first = actions.find(
                            ([cardIndex]) => cardIndex === i
                        )?.[1];
                        const trigger = page(card).querySelector(
                            '[data-form-dropdown-toggle],[data-form-modal-target],[data-form-drawer-target],[data-form-collapse-toggle]'
                        );
                        if (trigger)
                            assert(
                                first?.value.id === trigger.id,
                                'open first ' + i
                            );
                    });
                    if (slug === 'file-input')
                        await window.clearSelectedFiles();
                    if (slug !== 'file-input')
                        assert(values.length, 'no agent edits');
                    assert(
                        actions.every(
                            ([, detail]) => detail.source === 'agent'
                        ),
                        'action source'
                    );
                    window.formChecks = {
                        cards,
                        frame,
                        page,
                        until,
                        delay,
                        assert,
                        appearance,
                        closeNative,
                        compare,
                    };
                    return (
                        slug +
                        ': ' +
                        count +
                        ' examples retained native styles; agent actions, restored state, steady height and overlay bounds passed.'
                    );
                },
                slug,
                counts[index]
            )
        );
        if (process.env.FORM_WIDTH) continue;
        for (const [width, direction, dark] of [
            [390, 'ltr', false],
            [390, 'rtl', true],
            [1024, 'ltr', true],
        ]) {
            await call('Emulation.setDeviceMetricsOverride', {
                width,
                height: 1000,
                deviceScaleFactor: 1,
                mobile: false,
            });
            console.log(
                await evaluate(
                    async (direction, dark) => {
                        const {
                            cards,
                            frame,
                            page,
                            until,
                            delay,
                            assert,
                            appearance,
                            closeNative,
                            compare,
                        } = window.formChecks;
                        cards.forEach((card) =>
                            card.dispatchEvent(
                                new CustomEvent('docs:appearance', {
                                    detail: { direction, dark },
                                })
                            )
                        );
                        await delay(500);
                        const sdk = cards.map((card) => appearance(page(card)));
                        cards.forEach((card) =>
                            card
                                .querySelector('[data-toggle-html-code]')
                                .click()
                        );
                        await until(
                            () =>
                                cards.every(
                                    (card) =>
                                        !frame(card).contentWindow
                                            .simulateAgent &&
                                        !card.querySelector(
                                            '.docs-agent-preview-pending'
                                        )
                                ),
                            'native switch'
                        );
                        cards.forEach((card) => closeNative(page(card)));
                        await delay(500);
                        cards.forEach((card, i) =>
                            compare(
                                appearance(page(card)),
                                sdk[i],
                                i + ' ' + direction + ' ' + dark
                            )
                        );
                        cards.forEach((card) =>
                            card
                                .querySelector('[data-toggle-agentic-code]')
                                .click()
                        );
                        await until(
                            () =>
                                cards.every(
                                    (card) =>
                                        frame(card).contentWindow
                                            .simulateAgent &&
                                        !card.querySelector(
                                            '.docs-agent-preview-pending'
                                        )
                                ),
                            'SDK switch'
                        );
                        return (
                            'Responsive native styles passed: ' +
                            innerWidth +
                            ' ' +
                            direction +
                            ' ' +
                            (dark ? 'dark' : 'light')
                        );
                    },
                    direction,
                    dark
                )
            );
        }
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('All 98 form controls browser checks passed.');
} finally {
    if (send) await send('Browser.close').catch(() => {});
    socket?.close();
    chrome.kill();
    if (chrome.exitCode === null && chrome.signalCode === null)
        await new Promise((done) => chrome.once('exit', done));
    await rm(profile, {
        recursive: true,
        force: true,
        maxRetries: 5,
        retryDelay: 200,
    });
    await new Promise((done) => server.close(done));
}
