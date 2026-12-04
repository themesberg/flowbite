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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-stepper-test-'));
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
        url: origin + '/docs/components/stepper/',
    });
    await evaluate(async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const assert = (ok, message) => {
            if (!ok) throw new Error(message);
        };
        const until = async (check, name) => {
            const started = performance.now();
            while (!check()) {
                if (performance.now() - started > 30000)
                    throw new Error('Timed out: ' + name);
                await delay(20);
            }
        };
        await until(
            () =>
                document.readyState === 'complete' &&
                document
                    .querySelector('[data-toggle-html-code]')
                    ?.classList.contains('!bg-neutral-tertiary'),
            'page'
        );
        const cards = [...document.querySelectorAll('.code-example')];
        assert(cards.length === 7, 'Seven stepper examples');
        const frame = (card) => card.querySelector('.iframe-code');
        const page = (card) => frame(card).contentDocument;
        const switchMode = async (sdk, targets = cards) => {
            targets.forEach((card) =>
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
                    targets.every(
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
            await delay(100);
        };
        const appearance = (card) => {
            const doc = page(card);
            return [...doc.querySelectorAll('#exampleWrapper *')]
                .filter((el) => !el.localName.startsWith('flowbite-'))
                .map((el) => {
                    const rect = el.getBoundingClientRect();
                    const style = doc.defaultView.getComputedStyle(el);
                    return {
                        tag: el.localName,
                        rect: el.closest('svg')
                            ? []
                            : [rect.x, rect.y, rect.width, rect.height],
                        styles: [
                            'display',
                            'color',
                            'fill',
                            'width',
                            'height',
                            'backgroundColor',
                            'borderRadius',
                            'borderWidth',
                            'borderColor',
                            'margin',
                            'padding',
                            'font',
                        ].map((key) => style[key]),
                    };
                });
        };
        const compare = (current, before, name) => {
            assert(
                current.length === before.length,
                'Same number of elements: ' + name
            );
            current.forEach((item, index) => {
                assert(
                    item.tag === before[index].tag,
                    'Same elements: ' + name
                );
                assert(
                    JSON.stringify(item.styles) ===
                        JSON.stringify(before[index].styles),
                    `Same styles: ${name} / ${index}: ${JSON.stringify(
                        item.styles
                    )} vs ${JSON.stringify(before[index].styles)}`
                );
                item.rect.forEach((value, axis) =>
                    assert(
                        Math.abs(value - before[index].rect[axis]) <= 1,
                        `Same geometry: ${name} / ${index} / ${axis}: ${item.rect} vs ${before[index].rect}`
                    )
                );
            });
        };
        const checkSpace = (card, index) => {
            const rect = page(card)
                .getElementById('exampleWrapper')
                .getBoundingClientRect();
            assert(
                Math.abs(rect.top - (frame(card).clientHeight - rect.bottom)) <=
                    1,
                `Balanced padding ${index}: top ${rect.top}, bottom ${
                    frame(card).clientHeight - rect.bottom
                }`
            );
            assert(
                page(card).documentElement.scrollWidth <=
                    frame(card).clientWidth,
                'No horizontal overflow ' + index
            );
        };
        window.stepperChecks = {
            delay,
            assert,
            until,
            cards,
            frame,
            page,
            switchMode,
            appearance,
            compare,
            checkSpace,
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
                        delay,
                        assert,
                        until,
                        cards,
                        frame,
                        page,
                        switchMode,
                        appearance,
                        compare,
                        checkSpace,
                    } = window.stepperChecks;
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark, theme },
                            })
                        )
                    );
                    await switchMode(false);
                    const originals = cards.map((card) => ({
                        height: frame(card).offsetHeight,
                        styles: appearance(card),
                    }));
                    await switchMode(true);
                    cards.forEach((card, index) => {
                        assert(
                            frame(card).offsetHeight ===
                                originals[index].height,
                            'Stable runtime height ' + index
                        );
                        compare(
                            appearance(card),
                            originals[index].styles,
                            'UI SDK ' + index
                        );
                        checkSpace(card, index);
                    });
                    const initial = cards.map(
                        (card) =>
                            page(card).getElementById('exampleWrapper')
                                .innerHTML
                    );
                    const highlighted = new Set();
                    const failures = [];
                    const formCard = cards.at(-1);
                    const formDoc = page(formCard);
                    const form = formDoc.querySelector('form');
                    let submitted;
                    let agentChanges = 0;
                    form.addEventListener('submit', (event) => {
                        event.preventDefault();
                        submitted = Object.fromEntries(
                            new formDoc.defaultView.FormData(form)
                        );
                    });
                    formDoc
                        .querySelector('flowbite-form')
                        .addEventListener('valuechange', (event) => {
                            if (event.detail.source === 'agent') agentChanges++;
                        });
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, index) => {
                                if (
                                    frame(card).offsetHeight !==
                                    originals[index].height
                                )
                                    failures.push(
                                        'Simulation height changed ' + index
                                    );
                                const doc = page(card);
                                const overlay = doc.querySelector(
                                    '.docs-agent-highlight:not([hidden])'
                                );
                                if (!overlay) return;
                                highlighted.add(index);
                                for (const target of [
                                    overlay,
                                    doc.querySelector(
                                        '.docs-agent-highlight-cursor'
                                    ),
                                ].filter(Boolean)) {
                                    const rect = target.getBoundingClientRect();
                                    if (
                                        rect.left < -1 ||
                                        rect.top < -1 ||
                                        rect.right >
                                            frame(card).clientWidth + 1 ||
                                        rect.bottom >
                                            frame(card).clientHeight + 1
                                    )
                                        failures.push(
                                            'Selection outside frame ' + index
                                        );
                                }
                            }),
                        16
                    );
                    cards.forEach((card) => {
                        const win = page(card).defaultView;
                        const timeout = win.setTimeout.bind(win);
                        win.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 100), ...args);
                    });
                    try {
                        await Promise.all(
                            cards.map((card) =>
                                frame(card).contentWindow.simulateAgent(
                                    new (frame(
                                        card
                                    ).contentWindow.AbortController)().signal
                                )
                            )
                        );
                    } finally {
                        clearInterval(monitor);
                    }
                    assert(!failures.length, failures[0]);
                    assert(
                        highlighted.size === cards.length,
                        'Every stepper was selected'
                    );
                    assert(
                        agentChanges === 3,
                        'Three form fields edited through the agent'
                    );
                    assert(
                        submitted?.email === 'alex@example.com' &&
                            submitted?.password === 'FlowbitePreview123!' &&
                            submitted?.terms === '',
                        'Native form submits valid values'
                    );
                    assert(
                        formDoc.getElementById('stepper-email').value === '' &&
                            formDoc.getElementById('stepper-password').value ===
                                '' &&
                            !formDoc.getElementById('stepper-terms').checked,
                        'Form values restored'
                    );
                    cards.forEach((card, index) => {
                        assert(
                            page(card).getElementById('exampleWrapper')
                                .innerHTML === initial[index],
                            'Markup unchanged ' + index
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay removed ' + index
                        );
                        compare(
                            appearance(card),
                            originals[index].styles,
                            'After simulation ' + index
                        );
                        checkSpace(card, index);
                    });
                    await switchMode(false);
                    cards.forEach((card, index) => {
                        compare(
                            appearance(card),
                            originals[index].styles,
                            'Back to HTML ' + index
                        );
                        assert(
                            frame(card).offsetHeight ===
                                originals[index].height,
                            'Stable restored height ' + index
                        );
                    });
                    const card = cards[0];
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            page(card).querySelector(
                                '.docs-agent-highlight:not([hidden])'
                            ),
                        'toolbar selection'
                    );
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            card
                                .querySelector('.toggle-agents')
                                .getAttribute('aria-pressed') === 'false' &&
                            !page(card).querySelector('.docs-agent-highlight'),
                        'toolbar stop'
                    );
                    assert(
                        frame(card).offsetHeight === originals[0].height,
                        'Stopping preserves height'
                    );
                    return {
                        width: innerWidth,
                        direction,
                        dark,
                        theme,
                        examples: cards.length,
                    };
                },
                direction,
                dark,
                theme
            )
        );
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Stepper browser checks passed.');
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
