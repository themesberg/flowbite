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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-input-field-test-'));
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
    await call('Page.navigate', { url: origin + '/docs/forms/input-field/' });
    console.log(
        await evaluate(async () => {
            const delay = (ms) =>
                new Promise((resolve) => setTimeout(resolve, ms));
            const until = async (condition, name) => {
                const start = performance.now();
                while (!condition()) {
                    if (performance.now() - start > 30000)
                        throw new Error('Timed out: ' + name);
                    await delay(25);
                }
            };
            const assert = (value, message) => {
                if (!value) throw new Error(message);
            };
            await until(
                () =>
                    document.readyState === 'complete' &&
                    document
                        .querySelector('[data-toggle-html-code]')
                        ?.classList.contains('!bg-neutral-tertiary'),
                'forms load'
            );
            const cards = [...document.querySelectorAll('.code-example')];
            assert(cards.length === 8, '8 input field examples');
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
                    ...doc.querySelectorAll(
                        'form,label:not(.sr-only),input,textarea,select,button'
                    ),
                ].map((el) => {
                    const style = doc.defaultView.getComputedStyle(el);
                    return {
                        tag: el.localName,
                        rect: rect(el),
                        color: style.color,
                        background: style.backgroundColor,
                        border: style.borderColor,
                        padding: style.padding,
                        font: style.font,
                        transform: style.transform,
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
            await delay(300);
            const vanilla = cards.map((card) => ({
                height: frame(card).clientHeight,
                controls: appearance(page(card)),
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
            await delay(300);
            cards.forEach((card, index) => {
                assert(
                    Math.abs(frame(card).clientHeight - vanilla[index].height) <
                        2,
                    `Initial height ${index}: ${frame(card).clientHeight} / ${
                        vanilla[index].height
                    }`
                );
                assert(
                    JSON.stringify(appearance(page(card))) ===
                        JSON.stringify(vanilla[index].controls),
                    `Control styles or geometry changed: ${index}: ${JSON.stringify(
                        {
                            native: vanilla[index].controls,
                            sdk: appearance(page(card)),
                        }
                    )}`
                );
                assert(
                    !card.classList.contains('code-expanded'),
                    `Code unexpectedly expanded: ${index}`
                );
            });
            const heights = cards.map((card) => frame(card).clientHeight);
            const state = (doc) =>
                [...doc.querySelectorAll('input,textarea,select')].map((el) => [
                    el.value,
                    el.checked,
                ]);
            const saved = cards.map((card) => state(page(card)));
            let reads = 0;
            let writes = 0;
            let submits = 0;
            const changedHeights = [];
            cards.forEach((card, index) => {
                const doc = page(card);
                const timeout = doc.defaultView.setTimeout.bind(
                    doc.defaultView
                );
                doc.defaultView.setTimeout = (fn, delay, ...args) =>
                    timeout(fn, Math.min(delay || 0, 70), ...args);
                doc.querySelector('flowbite-form').addEventListener(
                    'valuechange',
                    (event) => {
                        if (event.detail.source === 'agent') writes++;
                    }
                );
                doc.addEventListener('submit', (event) => {
                    submits++;
                    assert(
                        event.defaultPrevented,
                        'Preview must not navigate on submit'
                    );
                });
                const observer = new MutationObserver(() => {
                    if (
                        doc.querySelector('.docs-agent-highlight:not([hidden])')
                    )
                        reads++;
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
                            changedHeights.push(index);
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
            assert(writes >= 22, `Agent values changed: ${writes}`);
            assert(submits === 1, `Expected one form submission: ${submits}`);
            assert(reads >= 8, `Expected highlights: ${reads}`);
            assert(
                !changedHeights.length,
                `Height changed during preview: ${changedHeights}`
            );
            cards.forEach((card, index) => {
                assert(
                    JSON.stringify(state(page(card))) ===
                        JSON.stringify(saved[index]),
                    `State restoration: ${index}`
                );
                assert(
                    !page(card).querySelector('.docs-agent-highlight'),
                    `Overlay cleanup: ${index}`
                );
            });
            window.formChecks = {
                cards,
                frame,
                page,
                appearance,
                until,
                delay,
                assert,
            };
            return 'All 8 input examples retain geometry and styles; real agent actions, validation, submissions, restoration, and steady preview height passed.';
        })
    );
    for (const [width, direction] of [
        [390, 'ltr'],
        [390, 'rtl'],
        [1024, 'ltr'],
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
                        } = window.formChecks;
                        cards.forEach((card) =>
                            card.dispatchEvent(
                                new CustomEvent('docs:appearance', {
                                    detail: { direction, dark },
                                })
                            )
                        );
                        await delay(350);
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
                        await delay(300);
                        cards.forEach((card, index) => {
                            assert(
                                JSON.stringify(appearance(page(card))) ===
                                    JSON.stringify(sdk[index]),
                                `Responsive styles: ${index}, ${direction}, dark=${dark}: ${JSON.stringify(
                                    {
                                        native: appearance(page(card)),
                                        sdk: sdk[index],
                                    }
                                )}`
                            );
                            const doc = page(card);
                            const wrapper =
                                doc.getElementById('exampleWrapper');
                            const box = wrapper.getBoundingClientRect();
                            assert(
                                Math.abs(
                                    box.top -
                                        (frame(card).clientHeight - box.bottom)
                                ) < 2,
                                `Unbalanced padding: ${index}`
                            );
                            assert(
                                doc.documentElement.scrollWidth <=
                                    frame(card).clientWidth + 1,
                                `Horizontal overflow: ${index}`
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
                        return `Input fields match native styles at ${innerWidth}px, ${direction}, ${
                            dark ? 'dark' : 'light'
                        }.`;
                    },
                    direction,
                    dark
                )
            );
        }
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Input field browser checks passed.');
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
