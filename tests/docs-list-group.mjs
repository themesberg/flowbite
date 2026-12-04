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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-list-group-test-'));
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
        url: origin + '/docs/components/list-group/',
    });
    console.log(
        await evaluate(async () => {
            const delay = (ms) =>
                new Promise((resolve) => setTimeout(resolve, ms));
            const assert = (value, message) => {
                if (!value) throw new Error(message);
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
                'list-group load'
            );
            const cards = [...document.querySelectorAll('.code-example')];
            assert(cards.length === 7, 'Seven list group examples');
            const frame = (card) => card.querySelector('.iframe-code');
            const page = (card) => frame(card).contentDocument;
            const rect = (el) => {
                const r = el.getBoundingClientRect();
                return [r.x, r.y, r.width, r.height].map(
                    (n) => Math.round(n * 10) / 10
                );
            };
            const appearance = (doc) =>
                [
                    ...doc
                        .querySelector('#exampleWrapper')
                        .querySelectorAll('ul,li,div,span,h5,p,button,a,img'),
                ]
                    .filter(
                        (el) =>
                            !el.closest('[role="tooltip"],ui-tooltip-content')
                    )
                    .map((el) => {
                        const style = doc.defaultView.getComputedStyle(el);
                        return {
                            tag: el.localName,
                            rect: rect(el),
                            color: style.color,
                            background: style.backgroundColor,
                            border: style.borderColor,
                            radius: style.borderRadius,
                            padding: style.padding,
                            font: style.font,
                        };
                    });
            await until(
                () =>
                    cards.every(
                        (card) =>
                            page(card)?.readyState === 'complete' &&
                            frame(card).clientHeight > 70
                    ),
                'vanilla examples'
            );
            const vanilla = cards.map((card) => ({
                height: frame(card).clientHeight,
                elements: appearance(page(card)),
            }));
            cards.forEach((card) =>
                card.querySelector('[data-toggle-agentic-code]').click()
            );
            await until(
                () =>
                    cards.every(
                        (card) =>
                            frame(card).contentWindow.simulateAgent &&
                            !card.querySelector('.docs-agent-preview-pending')
                    ),
                'SDK examples'
            );
            cards.forEach((card, index) => {
                assert(
                    Math.abs(frame(card).clientHeight - vanilla[index].height) <
                        2,
                    `Initial preview height: ${index}`
                );
                assert(
                    JSON.stringify(appearance(page(card))) ===
                        JSON.stringify(vanilla[index].elements),
                    `List group styles changed: ${index}\n${JSON.stringify({
                        changes: appearance(page(card)).flatMap((el, i) =>
                            JSON.stringify(el) ===
                            JSON.stringify(vanilla[index].elements[i])
                                ? []
                                : [
                                      {
                                          sdk: el,
                                          vanilla: vanilla[index].elements[i],
                                      },
                                  ]
                        ),
                    })}`
                );
                assert(
                    !card.classList.contains('code-expanded'),
                    `Code unexpectedly expanded: ${index}`
                );
            });
            let presses = 0;
            let highlights = 0;
            let hints = 0;
            const heights = cards.map((card) => frame(card).clientHeight);
            const states = cards.map(
                (card) =>
                    page(card).getElementById('exampleWrapper').textContent
            );
            const heightChanges = [];
            cards.forEach((card) => {
                const doc = page(card);
                const timeout = doc.defaultView.setTimeout.bind(
                    doc.defaultView
                );
                doc.defaultView.setTimeout = (fn, delay, ...args) =>
                    timeout(fn, Math.min(delay || 0, 100), ...args);
                doc.querySelectorAll('ui-button').forEach((root) =>
                    root.addEventListener('action', (event) => {
                        if (event.detail.source === 'agent') presses++;
                    })
                );
                doc.querySelectorAll('ui-tooltip').forEach((popup) =>
                    popup.addEventListener('openchange', (event) => {
                        if (
                            event.detail.value &&
                            event.detail.source === 'agent'
                        )
                            hints++;
                    })
                );
                const observer = new MutationObserver(() => {
                    if (
                        doc.querySelector('.docs-agent-highlight:not([hidden])')
                    )
                        highlights++;
                });
                observer.observe(doc.body, {
                    subtree: true,
                    childList: true,
                    attributes: true,
                    attributeFilter: ['hidden'],
                });
                card.querySelector('.toggle-agents').click();
            });
            const monitor = setInterval(
                () =>
                    cards.forEach((card, index) => {
                        if (
                            Math.abs(
                                frame(card).clientHeight - heights[index]
                            ) > 1
                        )
                            heightChanges.push(index);
                    }),
                10
            );
            await until(
                () =>
                    cards.every(
                        (card) =>
                            card
                                .querySelector('.toggle-agents')
                                .getAttribute('aria-pressed') === 'false'
                    ),
                'simulations finish'
            );
            clearInterval(monitor);
            assert(presses === 7, `Enabled list actions: ${presses}`);
            assert(hints === 1, `Opened the remove tooltip: ${hints}`);
            assert(highlights >= 7, `Visible hero selections: ${highlights}`);
            assert(
                !heightChanges.length,
                `Preview height changed: ${heightChanges}`
            );
            cards.forEach((card, index) => {
                assert(
                    page(card).getElementById('exampleWrapper').textContent ===
                        states[index],
                    `List group state was changed: ${index}`
                );
                assert(
                    !page(card).querySelector('.docs-agent-highlight'),
                    `Overlay cleanup: ${index}`
                );
            });
            window.listGroupChecks = {
                cards,
                frame,
                page,
                appearance,
                until,
                delay,
                assert,
            };
            return 'All seven list groups retain native geometry and styles; row reading, enabled controls, tooltip interactions, and stable preview heights passed.';
        })
    );
    for (const [width, direction] of [
        [390, 'ltr'],
        [390, 'rtl'],
        [1024, 'ltr'],
        [1920, 'rtl'],
    ]) {
        await call('Emulation.setDeviceMetricsOverride', {
            width,
            height: 900,
            deviceScaleFactor: 1,
            mobile: false,
        });
        for (const dark of [false, true]) {
            console.log(
                await evaluate(
                    async (direction, dark) => {
                        const {
                            cards,
                            frame,
                            page,
                            appearance,
                            until,
                            delay,
                            assert,
                        } = window.listGroupChecks;
                        cards.forEach((card) =>
                            card.dispatchEvent(
                                new CustomEvent('docs:appearance', {
                                    detail: { direction, dark },
                                })
                            )
                        );
                        await delay(250);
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
                            'native comparison'
                        );
                        cards.forEach((card, index) => {
                            assert(
                                JSON.stringify(appearance(page(card))) ===
                                    JSON.stringify(sdk[index]),
                                `Responsive style mismatch: ${index}, ${direction}, dark=${dark}\n${JSON.stringify(
                                    {
                                        changes: appearance(page(card)).flatMap(
                                            (el, i) =>
                                                JSON.stringify(el) ===
                                                JSON.stringify(sdk[index][i])
                                                    ? []
                                                    : [
                                                          {
                                                              native: el,
                                                              sdk: sdk[index][
                                                                  i
                                                              ],
                                                          },
                                                      ]
                                        ),
                                    }
                                )}`
                            );
                            const doc = page(card);
                            const box = doc
                                .getElementById('exampleWrapper')
                                .getBoundingClientRect();
                            assert(
                                Math.abs(
                                    box.top -
                                        (frame(card).clientHeight - box.bottom)
                                ) < 2,
                                `Balanced padding: ${index}`
                            );
                            assert(
                                doc.documentElement.scrollWidth <=
                                    frame(card).clientWidth + 1,
                                `Horizontal overflow: ${index}: ${
                                    doc.documentElement.scrollWidth
                                }/${frame(card).clientWidth}`
                            );
                        });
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
                            'SDK restore'
                        );
                        // Check the hero cursor and size labels on a narrow preview.
                        const card = cards[0];
                        const doc = page(card);
                        const timeout = doc.defaultView.setTimeout.bind(
                            doc.defaultView
                        );
                        doc.defaultView.setTimeout = (fn, delay, ...args) =>
                            timeout(fn, Math.min(delay || 0, 200), ...args);
                        card.querySelector('.toggle-agents').click();
                        await until(
                            () =>
                                doc.querySelector(
                                    '.docs-agent-highlight:not([hidden])'
                                ),
                            'visible selection'
                        );
                        await delay(30);
                        const cursor = doc
                            .querySelector('.docs-agent-highlight-cursor')
                            .getBoundingClientRect();
                        const size = doc
                            .querySelector('.docs-agent-highlight-dimensions')
                            .getBoundingClientRect();
                        assert(
                            cursor.right <= size.left ||
                                cursor.left >= size.right ||
                                cursor.bottom <= size.top ||
                                cursor.top >= size.bottom,
                            'Cursor does not overlap dimensions'
                        );
                        assert(
                            cursor.left >= 0 &&
                                cursor.right <= frame(card).clientWidth + 1,
                            'Cursor stays within the preview'
                        );
                        await until(
                            () =>
                                card
                                    .querySelector('.toggle-agents')
                                    .getAttribute('aria-pressed') === 'false',
                            'selection finishes'
                        );
                        return `List groups match native styles at ${innerWidth}px, ${direction}, ${
                            dark ? 'dark' : 'light'
                        }, with balanced padding and clear cursor labels.`;
                    },
                    direction,
                    dark
                )
            );
        }
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('List groups browser checks passed.');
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
