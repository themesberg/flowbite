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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-rating-test-'));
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
        url: origin + '/docs/components/rating/',
    });
    await evaluate(async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
        const assert = (ok, message) => {
            if (!ok) throw new Error(message);
        };
        const until = async (check, name) => {
            const start = performance.now();
            while (!check()) {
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
            'page'
        );
        const cards = [...document.querySelectorAll('.code-example')];
        assert(cards.length === 8, 'Eight rating examples');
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
            await delay(100);
        };
        const rect = (el) => {
            const r = el.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(
                (n) => Math.round(n * 10) / 10
            );
        };
        const appearance = (card) => {
            const doc = page(card),
                win = doc.defaultView;
            const boxes = [
                ...doc.querySelectorAll(
                    '#exampleWrapper svg, #exampleWrapper img, #exampleWrapper a, #exampleWrapper button, #exampleWrapper p, #exampleWrapper dt, #exampleWrapper dd, #exampleWrapper span, #exampleWrapper h3, #exampleWrapper h4, #exampleWrapper time, #exampleWrapper footer, #exampleWrapper aside'
                ),
            ].map((el) => {
                const s = win.getComputedStyle(el);
                return {
                    rect: rect(el),
                    color: s.color,
                    background: s.backgroundColor,
                    border: s.borderColor,
                    radius: s.borderRadius,
                    padding: s.padding,
                    font: s.font,
                };
            });
            const texts = [],
                walker = doc.createTreeWalker(
                    doc.getElementById('exampleWrapper'),
                    4
                );
            while (walker.nextNode()) {
                const node = walker.currentNode,
                    raw = node.textContent,
                    text = raw.replace(/\s+/g, ' ').trim();
                if (!text) continue;
                const range = doc.createRange();
                range.setStart(node, raw.search(/\S/));
                range.setEnd(node, raw.trimEnd().length);
                const s = win.getComputedStyle(node.parentElement);
                texts.push({
                    text,
                    rect: rect(range),
                    font: s.font,
                    color: s.color,
                });
            }
            return { boxes, texts };
        };
        const state = (card) =>
            [...page(card).querySelectorAll('flowbite-rating')].map((host) =>
                host.api.getDetails()
            );
        const compare = (actual, before, label) => {
            for (const group of ['boxes', 'texts']) {
                assert(
                    actual[group].length === before[group].length,
                    `${label} number of ${group}`
                );
                actual[group].forEach((current, i) => {
                    const old = before[group][i];
                    for (const key of Object.keys(current).filter(
                        (key) => key !== 'rect'
                    ))
                        assert(
                            old[key] === current[key],
                            `${label} ${group} ${i} ${key}: ${old[key]} / ${current[key]}`
                        );
                    current.rect.forEach((n, j) =>
                        assert(
                            Math.abs(n - old.rect[j]) <= 1,
                            `${label} ${group} ${i} axis ${j}: ${current.rect} / ${old.rect}`
                        )
                    );
                });
            }
        };
        const checkSpace = (card, i) => {
            const r = page(card)
                .getElementById('exampleWrapper')
                .getBoundingClientRect();
            assert(
                Math.abs(r.top - (frame(card).clientHeight - r.bottom)) <= 1,
                `Balanced padding ${i}: ${r.top} / ${
                    frame(card).clientHeight - r.bottom
                }`
            );
            assert(
                page(card).documentElement.scrollWidth <=
                    frame(card).clientWidth,
                `No horizontal overflow ${i}`
            );
        };
        window.ratingChecks = {
            delay,
            assert,
            until,
            cards,
            frame,
            page,
            switchMode,
            appearance,
            state,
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
                        state,
                        compare,
                        checkSpace,
                    } = window.ratingChecks;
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
                    cards.forEach((card, i) => {
                        assert(
                            frame(card).offsetHeight === originals[i].height,
                            `Mode height ${i}: ${frame(card).offsetHeight} / ${
                                originals[i].height
                            }`
                        );
                        compare(
                            appearance(card),
                            originals[i].styles,
                            `Example ${i}`
                        );
                        checkSpace(card, i);
                    });
                    const initial = cards.map(state),
                        heights = cards.map((card) => frame(card).offsetHeight),
                        presses = cards.map(() => []),
                        selections = cards.map(() => 0);
                    cards.forEach((card, i) => {
                        const win = page(card).defaultView,
                            timeout = win.setTimeout.bind(win);
                        win.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 60), ...args);
                        page(card)
                            .querySelectorAll('ui-button')
                            .forEach((button) =>
                                button.addEventListener('action', (event) => {
                                    assert(
                                        event.detail.source === 'agent',
                                        'Agent event source'
                                    );
                                    presses[i].push(
                                        button.textContent
                                            .replace(/\s+/g, ' ')
                                            .trim()
                                    );
                                })
                            );
                    });
                    const failures = [];
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, i) => {
                                if (frame(card).offsetHeight !== heights[i])
                                    failures.push('Height changed ' + i);
                                if (
                                    JSON.stringify(state(card)) !==
                                    JSON.stringify(initial[i])
                                )
                                    failures.push('Review data changed ' + i);
                                const highlight = page(card).querySelector(
                                    '.docs-agent-highlight'
                                );
                                if (
                                    highlight &&
                                    highlight.getBoundingClientRect().width
                                )
                                    selections[i]++;
                            }),
                        16
                    );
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
                    const expected = [
                        [],
                        [],
                        ['73 reviews'],
                        [],
                        ['5 star', '4 star', '3 star', '2 star', '1 star'],
                        ['Read all reviews'],
                        ['Read more', 'Helpful'],
                        ['Helpful'],
                    ];
                    cards.forEach((card, i) => {
                        assert(
                            JSON.stringify(presses[i]) ===
                                JSON.stringify(expected[i]),
                            'Review actions ' + i + ': ' + presses[i]
                        );
                        assert(
                            selections[i] > 0,
                            'Visible agent selection ' + i
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay removed ' + i
                        );
                        compare(
                            appearance(card),
                            originals[i].styles,
                            `After replay ${i}`
                        );
                        checkSpace(card, i);
                    });
                    await switchMode(false);
                    const card = cards[0];
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            !!page(card).querySelector(
                                '.docs-agent-highlight'
                            ) &&
                            !card.querySelector('.docs-agent-preview-pending'),
                        'toolbar start'
                    );
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            card
                                .querySelector('.toggle-agents')
                                .getAttribute('aria-pressed') === 'false',
                        'toolbar stop'
                    );
                    await delay(100);
                    assert(
                        !page(card).querySelector('.docs-agent-highlight'),
                        'Stopped overlay removed'
                    );
                    assert(
                        frame(card).offsetHeight === heights[0],
                        'Stopped height preserved'
                    );
                    assert(
                        JSON.stringify(state(card)) ===
                            JSON.stringify(initial[0]),
                        'Stopped score preserved'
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
    // Native controls stay keyboard accessible inside the SDK example.
    await evaluate(async () => {
        const { cards, page, frame, switchMode } = window.ratingChecks;
        await switchMode(true);
        const card = cards[6],
            doc = page(card);
        card.scrollIntoView({ block: 'center' });
        doc.querySelectorAll('ui-button').forEach((host) =>
            host.addEventListener('action', (event) => {
                window.ratingKeyboardSource = event.detail.source;
            })
        );
        frame(card).focus();
        doc.querySelector('button').focus();
    });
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
        await evaluate(() => window.ratingKeyboardSource),
        'keyboard',
        'Keyboard uses the normal button action'
    );
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Rating browser checks passed.');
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
