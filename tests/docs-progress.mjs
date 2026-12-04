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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-progress-test-'));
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
        url: origin + '/docs/components/progress/',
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
        assert(cards.length === 5, 'Five progress examples');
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
                sdk = !!doc.querySelector('ui-progress');
            const tracks = [
                ...doc.querySelectorAll(
                    sdk
                        ? 'ui-progress-track'
                        : '#exampleWrapper div.w-full.bg-neutral-quaternary'
                ),
            ];
            const boxes = tracks
                .flatMap((track) => [track, track.firstElementChild])
                .map((el) => {
                    const s = doc.defaultView.getComputedStyle(el);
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
            const texts = [];
            const walker = doc.createTreeWalker(
                doc.getElementById('exampleWrapper'),
                4
            );
            while (walker.nextNode()) {
                const node = walker.currentNode,
                    text = node.textContent.trim();
                if (!text) continue;
                const range = doc.createRange();
                range.selectNodeContents(node);
                const s = doc.defaultView.getComputedStyle(node.parentElement);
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
            [...page(card).querySelectorAll('ui-progress')].map((root) => ({
                value: root.getAttribute('value'),
                now: root.getAttribute('aria-valuenow'),
                text: root.getAttribute('aria-valuetext'),
                label: root.querySelector('ui-progress-value')?.textContent,
                width: root.querySelector('ui-progress-indicator').style.width,
            }));
        const checkSpace = (card, index) => {
            const r = page(card)
                .getElementById('exampleWrapper')
                .getBoundingClientRect();
            assert(
                Math.abs(r.top - (frame(card).clientHeight - r.bottom)) <= 1,
                `Balanced padding ${index}: ${r.top} / ${
                    frame(card).clientHeight - r.bottom
                }`
            );
            assert(
                page(card).documentElement.scrollWidth <=
                    frame(card).clientWidth,
                'No horizontal overflow ' + index
            );
        };
        window.progressChecks = {
            delay,
            assert,
            until,
            cards,
            frame,
            page,
            switchMode,
            appearance,
            state,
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
                        checkSpace,
                    } = window.progressChecks;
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
                            `Mode height ${index}: ${
                                frame(card).offsetHeight
                            } / ${originals[index].height}`
                        );
                        checkSpace(card, index);
                        const actual = appearance(card),
                            before = originals[index].styles;
                        for (const group of ['boxes', 'texts']) {
                            assert(
                                actual[group].length === before[group].length,
                                'Same number of ' + group + ' ' + index
                            );
                            actual[group].forEach((current, i) => {
                                const old = before[group][i];
                                for (const key of Object.keys(current).filter(
                                    (key) => key !== 'rect'
                                ))
                                    assert(
                                        old[key] === current[key],
                                        `Style ${index} ${group} ${i} ${key}: ${old[key]} / ${current[key]}`
                                    );
                                current.rect.forEach((n, j) =>
                                    assert(
                                        Math.abs(n - old.rect[j]) <= 1,
                                        `Geometry ${index} ${group} ${i} axis ${j}: ${current.rect} / ${old.rect}`
                                    )
                                );
                            });
                        }
                    });
                    const initial = cards.map(state);
                    const heights = cards.map(
                        (card) => frame(card).offsetHeight
                    );
                    const values = cards.map(() => []);
                    const observers = cards.map((card, index) => {
                        const win = page(card).defaultView;
                        const observer = new win.MutationObserver((records) =>
                            records.forEach((record) =>
                                values[index].push(
                                    record.target.getAttribute('value')
                                )
                            )
                        );
                        page(card)
                            .querySelectorAll('ui-progress')
                            .forEach((root) =>
                                observer.observe(root, {
                                    attributes: true,
                                    attributeFilter: ['value'],
                                })
                            );
                        const timeout = win.setTimeout.bind(win);
                        win.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 80), ...args);
                        return observer;
                    });
                    const failures = [];
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, index) => {
                                if (frame(card).offsetHeight !== heights[index])
                                    failures.push('Height changed ' + index);
                                const doc = page(card);
                                doc.querySelectorAll('ui-progress').forEach(
                                    (root) => {
                                        const track = root
                                            .querySelector('ui-progress-track')
                                            .getBoundingClientRect();
                                        const fill = root
                                            .querySelector(
                                                'ui-progress-indicator'
                                            )
                                            .getBoundingClientRect();
                                        if (
                                            fill.width < 0 ||
                                            fill.width > track.width + 1
                                        )
                                            failures.push(
                                                'Fill outside track ' + index
                                            );
                                        if (
                                            direction === 'rtl' &&
                                            Math.abs(fill.right - track.right) >
                                                1
                                        )
                                            failures.push(
                                                'RTL fill origin ' + index
                                            );
                                        const value =
                                            root.querySelector(
                                                'ui-progress-value'
                                            );
                                        if (
                                            value &&
                                            value.textContent !==
                                                root.getAttribute(
                                                    'aria-valuetext'
                                                )
                                        )
                                            failures.push(
                                                'Stale value label ' + index
                                            );
                                    }
                                );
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
                        observers.forEach((observer) => observer.disconnect());
                    }
                    assert(!failures.length, failures[0]);
                    cards.forEach((card, index) => {
                        assert(
                            JSON.stringify(state(card)) ===
                                JSON.stringify(initial[index]),
                            'Restored state ' + index
                        );
                        assert(
                            values[index].includes('100') &&
                                new Set(values[index]).size >= 4,
                            'Task advanced to completion ' + index
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay removed ' + index
                        );
                        assert(
                            !page(card).head.textContent.includes(
                                'transition: width'
                            ),
                            'Temporary animation removed ' + index
                        );
                    });
                    // Exercise the toolbar path from vanilla, including stopping a run.
                    await switchMode(false);
                    const card = cards[0];
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            !!page(card).querySelector('ui-progress') &&
                            !card.querySelector('.docs-agent-preview-pending'),
                        'toolbar start'
                    );
                    await until(
                        () =>
                            page(card)
                                .querySelector('ui-progress')
                                ?.getAttribute('value') !== '45',
                        'first update'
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
                        page(card)
                            .querySelector('ui-progress')
                            .getAttribute('value') === '45',
                        'Stop restores initial value'
                    );
                    assert(
                        frame(card).offsetHeight === heights[0],
                        'Stop preserves height'
                    );
                    return {
                        width: innerWidth,
                        direction,
                        dark,
                        theme,
                        examples: cards.length,
                        bars: 11,
                    };
                },
                direction,
                dark,
                theme
            )
        );
    }
    // Check an intermediate animated width and reduced-motion behavior in a real browser.
    await evaluate(async () => {
        const { cards, page, frame, delay, assert } = window.progressChecks;
        const doc = page(cards[0]),
            win = doc.defaultView,
            root = doc.querySelector('ui-progress');
        const controller = new win.AbortController();
        const run = win.simulateAgent(controller.signal);
        await delay(800);
        const width = root
            .querySelector('ui-progress-indicator')
            .getBoundingClientRect().width;
        const track = root
            .querySelector('ui-progress-track')
            .getBoundingClientRect().width;
        assert(
            width > track * 0.45 && width < track * 0.67,
            'Progress moves smoothly between readings'
        );
        controller.abort();
        await run;
        assert(
            root.getAttribute('value') === '45',
            'Animation abort restores value'
        );
    });
    await call('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    });
    await evaluate(async () => {
        const { cards, page, assert } = window.progressChecks;
        const doc = page(cards[0]),
            win = doc.defaultView;
        const controller = new win.AbortController();
        const run = win.simulateAgent(controller.signal);
        assert(
            win.getComputedStyle(doc.querySelector('ui-progress-indicator'))
                .transitionDuration === '0s',
            'Reduced motion has no transition'
        );
        controller.abort();
        await run;
    });
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Progress browser checks passed.');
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
