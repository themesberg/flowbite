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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-pagination-test-'));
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
    await call('Emulation.setDeviceMetricsOverride', {
        width: 1920,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await call('Page.navigate', {
        url: origin + '/docs/components/pagination/',
    });
    await evaluate(async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const assert = (ok, message) => {
            if (!ok) throw new Error(message);
        };
        const until = async (condition, name) => {
            const start = performance.now();
            while (!condition()) {
                if (performance.now() - start > 30000)
                    throw new Error('Timed out: ' + name);
                await delay(25);
            }
        };
        await until(
            () =>
                document.readyState === 'complete' &&
                document
                    .querySelector('[data-toggle-html-code]')
                    ?.classList.contains('!bg-neutral-tertiary'),
            'pagination page'
        );
        const cards = [...document.querySelectorAll('.code-example')];
        assert(cards.length === 11, 'Eleven pagination examples');
        const frame = (card) => card.querySelector('.iframe-code');
        const page = (card) => frame(card).contentDocument;
        const switchMode = async (sdk) => {
            cards.forEach((card) =>
                card
                    .querySelector(
                        sdk
                            ? '[data-toggle-agentic-code]'
                            : '[data-toggle-html-code]'
                    )
                    .click()
            );
            await until(
                () =>
                    cards.every(
                        (card) =>
                            Boolean(frame(card).contentWindow.simulateAgent) ===
                                sdk &&
                            !card.querySelector(
                                '.docs-agent-preview-pending'
                            ) &&
                            page(card).readyState === 'complete'
                    ),
                'runtime'
            );
            await delay(120);
        };
        const controls = (card) => [
            ...page(card).querySelectorAll(
                '#exampleWrapper a, #exampleWrapper button, #exampleWrapper input, #exampleWrapper select, #exampleWrapper [data-page-label]'
            ),
        ];
        const appearance = (card) =>
            controls(card).map((el) => {
                const r = el.getBoundingClientRect(),
                    s = page(card).defaultView.getComputedStyle(el);
                return {
                    rect: [r.x, r.y, r.width, r.height].map(
                        (n) => Math.round(n * 10) / 10
                    ),
                    color: s.color,
                    background: s.backgroundColor,
                    border: s.borderColor,
                    radius: s.borderRadius,
                    padding: s.padding,
                    font: s.font,
                    shadow:
                        s.boxShadow.replace(
                            /rgba\(0, 0, 0, 0\) 0px 0px 0px 0px(?:, )?/g,
                            ''
                        ) || 'none',
                };
            });
        const state = (card) =>
            [...page(card).querySelectorAll('ui-pagination')].map((root) => ({
                page: root.page,
                count: root.api.getPageCount(),
                size: root.getAttribute('page-size'),
                fields: [...root.querySelectorAll('input,select')].map(
                    (field) => field.value
                ),
            }));
        window.paginationChecks = {
            cards,
            frame,
            page,
            switchMode,
            controls,
            appearance,
            state,
            delay,
            until,
            assert,
        };
    });
    for (const [width, direction, dark, theme] of [
        [1920, 'ltr', false, 'modern'],
        [390, 'ltr', false, 'modern'],
        [390, 'rtl', true, 'modern'],
        [1024, 'ltr', true, 'minimal'],
        [1920, 'rtl', true, 'playful'],
    ]) {
        await call('Emulation.setDeviceMetricsOverride', {
            width,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false,
        });
        console.log(
            await evaluate(
                async (direction, dark, theme) => {
                    const {
                        cards,
                        frame,
                        page,
                        switchMode,
                        controls,
                        appearance,
                        state,
                        delay,
                        until,
                        assert,
                    } = window.paginationChecks;
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark, theme },
                            })
                        )
                    );
                    await switchMode(false);
                    const native = cards.map(appearance),
                        heights = cards.map((card) => frame(card).clientHeight);
                    const widths = cards.map(
                        (card) => page(card).documentElement.scrollWidth
                    );
                    await switchMode(true);
                    cards.forEach((card, i) => {
                        assert(
                            !card.classList.contains('code-expanded'),
                            'Code remains collapsed ' + i
                        );
                        assert(
                            frame(card).clientHeight === heights[i],
                            'Stable height on entry ' +
                                i +
                                ': ' +
                                heights[i] +
                                ' -> ' +
                                frame(card).clientHeight
                        );
                        const sdk = appearance(card);
                        assert(
                            sdk.length === native[i].length,
                            'Same number of controls ' + i
                        );
                        const differences = sdk
                            .map((item, j) => ({
                                j,
                                native: native[i][j],
                                sdk: item,
                            }))
                            .filter(({ native, sdk }) =>
                                Object.keys(native).some((key) =>
                                    key === 'rect'
                                        ? native.rect.some(
                                              (value, j) =>
                                                  Math.abs(
                                                      value - sdk.rect[j]
                                                  ) > 1
                                          )
                                        : native[key] !== sdk[key]
                                )
                            );
                        assert(
                            !differences.length,
                            'Native styles ' +
                                i +
                                ' ' +
                                innerWidth +
                                ': ' +
                                JSON.stringify(differences.slice(0, 3))
                        );
                        assert(
                            page(card).documentElement.scrollWidth <=
                                widths[i] + 1,
                            'No additional horizontal overflow ' + i
                        );
                        const wrapper = page(card)
                            .getElementById('exampleWrapper')
                            .getBoundingClientRect();
                        assert(
                            Math.abs(
                                wrapper.top -
                                    (frame(card).clientHeight - wrapper.bottom)
                            ) <= 1,
                            'Balanced preview padding ' + i
                        );
                    });
                    const initial = cards.map(state),
                        events = cards.map(() => []),
                        changes = [];
                    let highlights = 0;
                    cards.forEach((card, i) => {
                        const doc = page(card),
                            timeout = doc.defaultView.setTimeout.bind(
                                doc.defaultView
                            );
                        doc.defaultView.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 60), ...args);
                        for (const root of doc.querySelectorAll(
                            'ui-pagination'
                        ))
                            root.addEventListener('pagechange', (event) =>
                                events[i].push(event.detail.value)
                            );
                        new MutationObserver(() => {
                            if (
                                doc.querySelector(
                                    '.docs-agent-highlight:not([hidden])'
                                )
                            )
                                highlights++;
                        }).observe(doc.body, {
                            subtree: true,
                            childList: true,
                            attributes: true,
                            attributeFilter: ['hidden'],
                        });
                        card.querySelector('.toggle-agents').click();
                    });
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, i) => {
                                if (frame(card).clientHeight !== heights[i])
                                    changes.push(i);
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
                    await delay(60);
                    assert(
                        !changes.length,
                        'No simulation height shifts ' + changes
                    );
                    assert(highlights >= 11, 'Agent overlays visible');
                    cards.forEach((card, i) => {
                        assert(
                            new Set(events[i]).size >= 3,
                            'Several page selections ' + i + ': ' + events[i]
                        );
                        assert(
                            JSON.stringify(state(card)) ===
                                JSON.stringify(initial[i]),
                            'State restored ' + i
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay removed ' + i
                        );
                    });
                    // Keyboard activation uses the same native button and page state.
                    const root = page(cards[0]).querySelector('ui-pagination');
                    frame(cards[0]).focus();
                    root.querySelector(
                        'ui-pagination-link[page="2"] button'
                    ).focus();
                    window.paginationKeyboardRoot = root;
                    return `All 11 pagination examples preserve styles, spacing, and stable heights at ${innerWidth}px ${direction} ${
                        dark ? 'dark' : 'light'
                    } ${theme}.`;
                },
                direction,
                dark,
                theme
            )
        );
        await call('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
            text: '\r',
        });
        await call('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key: 'Enter',
            code: 'Enter',
            windowsVirtualKeyCode: 13,
        });
        assert.equal(
            await evaluate(() => window.paginationKeyboardRoot.page),
            2,
            'Native keyboard paging'
        );
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Pagination browser checks passed.');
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
