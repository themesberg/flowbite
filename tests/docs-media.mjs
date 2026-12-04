import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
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
            '.mp4': 'video/mp4',
        };
        response.setHeader(
            'Content-Type',
            types[extname(file)] ||
                (pathname.endsWith('/')
                    ? 'text/html'
                    : 'application/octet-stream')
        );
        response.setHeader('Accept-Ranges', 'bytes');
        const range = request.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
        if (range) {
            const start = Number(range[1]);
            const end = range[2]
                ? Math.min(Number(range[2]), body.length - 1)
                : body.length - 1;
            if (start >= body.length || end < start) {
                response.writeHead(416).end();
                return;
            }
            response.writeHead(206, {
                'Content-Range': `bytes ${start}-${end}/${body.length}`,
                'Content-Length': end - start + 1,
            });
            response.end(body.subarray(start, end + 1));
        } else {
            response.setHeader('Content-Length', body.length);
            response.end(body);
        }
    } catch {
        response.writeHead(404).end();
    }
});
await new Promise((done) => server.listen(0, '127.0.0.1', done));
const origin = `http://127.0.0.1:${server.address().port}`;
const profile = await mkdtemp(join(tmpdir(), 'flowbite-media-test-'));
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
    for (const [component, count, kind] of [
        ['typography', 5, 'flowbite-typography'],
        ['qr-code', 7, 'flowbite-qr-code'],
        ['video', 7, 'flowbite-video'],
    ].filter(
        ([component]) => !process.argv[2] || component === process.argv[2]
    )) {
        await call('Page.navigate', {
            url: origin + '/docs/components/' + component + '/',
        });
        await evaluate(
            async (component, count, kind) => {
                const delay = (ms) =>
                    new Promise((resolve) => setTimeout(resolve, ms));
                const assert = (ok, message) => {
                    if (!ok) throw new Error(message);
                };
                const until = async (check, name) => {
                    const start = performance.now();
                    while (!check()) {
                        if (performance.now() - start > 30000)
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
                const cards = [
                    ...document.querySelectorAll('.code-example'),
                ].filter((card) =>
                    card.querySelector('template[data-agentic-markup]')
                );
                assert(cards.length === count, component + ' example count');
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
                                    Boolean(
                                        frame(card).contentWindow.simulateAgent
                                    ) === sdk &&
                                    !card.querySelector(
                                        '.docs-agent-preview-pending'
                                    ) &&
                                    page(card).readyState === 'complete'
                            ),
                        'runtime ' + component
                    );
                    if (component === 'video')
                        await until(
                            () =>
                                targets.every(
                                    (card) =>
                                        page(card).querySelector('video')
                                            .readyState >= 2
                                ),
                            'video data'
                        );
                    await delay(100);
                };
                const appearance = (card) => {
                    const doc = page(card);
                    const selector =
                        component === 'video'
                            ? '#exampleWrapper video'
                            : component === 'qr-code'
                            ? '#exampleWrapper div, #exampleWrapper input, #exampleWrapper button, #exampleWrapper a, #exampleWrapper img, #exampleWrapper p, #exampleWrapper h5, #qrcode > svg'
                            : '#exampleWrapper article, #exampleWrapper article *';
                    return [...doc.querySelectorAll(selector)].map((el) => {
                        const rect = el.getBoundingClientRect();
                        const style = doc.defaultView.getComputedStyle(el);
                        return {
                            tag: el.localName,
                            rect: [rect.x, rect.y, rect.width, rect.height],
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
                                'padding',
                                'font',
                            ].map((key) => style[key]),
                        };
                    });
                };
                const compare = (current, before, name) => {
                    assert(
                        current.length === before.length,
                        'Same number of elements: ' +
                            name +
                            ': ' +
                            current.length +
                            '/' +
                            before.length
                    );
                    current.forEach((item, index) => {
                        assert(
                            item.tag === before[index].tag,
                            'Same elements: ' + name
                        );
                        assert(
                            JSON.stringify(item.styles) ===
                                JSON.stringify(before[index].styles),
                            `Same styles: ${name}/${index}: ${JSON.stringify(
                                item.styles
                            )} vs ${JSON.stringify(before[index].styles)}`
                        );
                        item.rect.forEach((value, axis) =>
                            assert(
                                Math.abs(value - before[index].rect[axis]) <= 1,
                                `Same geometry: ${name}/${index}/${axis}: ${item.rect} vs ${before[index].rect}`
                            )
                        );
                    });
                };
                const checkSpace = (card, index) => {
                    const rect = page(card)
                        .getElementById('exampleWrapper')
                        .getBoundingClientRect();
                    assert(
                        Math.abs(
                            rect.top - (frame(card).clientHeight - rect.bottom)
                        ) <= 1,
                        `Balanced padding ${component}/${index}: ${
                            rect.top
                        } / ${frame(card).clientHeight - rect.bottom}`
                    );
                    assert(
                        page(card).documentElement.scrollWidth <=
                            frame(card).clientWidth,
                        'No horizontal overflow ' + component + '/' + index
                    );
                };
                const values = async (card) => {
                    const entries = await page(card)
                        .defaultView.FlowbiteUISDK.createAgent()
                        .query({ kind });
                    return JSON.stringify(entries.map((entry) => entry.value));
                };
                window.mediaChecks = {
                    component,
                    count,
                    kind,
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
                    values,
                };
            },
            component,
            count,
            kind
        );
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
                            component,
                            assert,
                            until,
                            delay,
                            cards,
                            frame,
                            page,
                            switchMode,
                            appearance,
                            compare,
                            checkSpace,
                            values,
                        } = window.mediaChecks;
                        cards.forEach((card) =>
                            card.dispatchEvent(
                                new CustomEvent('docs:appearance', {
                                    detail: { direction, dark, theme },
                                })
                            )
                        );
                        await switchMode(false);
                        if (component === 'video') {
                            cards.forEach((card) => {
                                const video = page(card).querySelector('video');
                                video.pause();
                                video.currentTime = 3;
                                video.volume = 0.4;
                                video.playbackRate = 1.25;
                            });
                            await until(
                                () =>
                                    cards.every(
                                        (card) =>
                                            !page(card).querySelector('video')
                                                .seeking
                                    ),
                                'native seek'
                            );
                        }
                        const original = cards.map((card) => ({
                            height: frame(card).offsetHeight,
                            styles: appearance(card),
                        }));
                        await switchMode(true);
                        cards.forEach((card, index) => {
                            assert(
                                frame(card).offsetHeight ===
                                    original[index].height,
                                `Stable runtime height ${component}/${index}: ${
                                    frame(card).offsetHeight
                                } / ${original[index].height}`
                            );
                            compare(
                                appearance(card),
                                original[index].styles,
                                component + '/UI SDK/' + index
                            );
                            checkSpace(card, index);
                            if (component === 'video') {
                                const video = page(card).querySelector('video');
                                assert(
                                    video.paused &&
                                        Math.abs(video.currentTime - 3) < 0.1 &&
                                        video.volume === 0.4 &&
                                        video.playbackRate === 1.25,
                                    'Media settings survive switch ' +
                                        index +
                                        ': ' +
                                        JSON.stringify({
                                            paused: video.paused,
                                            time: video.currentTime,
                                            volume: video.volume,
                                            rate: video.playbackRate,
                                            ready: video.readyState,
                                        })
                                );
                            }
                        });
                        const initial = await Promise.all(cards.map(values));
                        const highlighted = new Set(),
                            failures = [],
                            mediaEvents = [];
                        cards.forEach((card, index) => {
                            const video = page(card).querySelector('video');
                            if (video) {
                                const events = [];
                                mediaEvents.push(events);
                                for (const name of ['play', 'pause', 'seeked'])
                                    video.addEventListener(name, () => {
                                        events.push(name);
                                        if (name === 'play' && !video.muted)
                                            failures.push(
                                                'Audible preview ' + index
                                            );
                                    });
                            }
                            const win = page(card).defaultView,
                                timeout = win.setTimeout.bind(win);
                            win.setTimeout = (fn, ms, ...args) =>
                                timeout(
                                    fn,
                                    ms > 2500 ? ms : Math.min(ms || 0, 100),
                                    ...args
                                );
                        });
                        const monitor = setInterval(
                            () =>
                                cards.forEach((card, index) => {
                                    if (
                                        frame(card).offsetHeight !==
                                        original[index].height
                                    )
                                        failures.push(
                                            'Height changed ' +
                                                component +
                                                '/' +
                                                index
                                        );
                                    const overlay = page(card).querySelector(
                                        '.docs-agent-highlight:not([hidden])'
                                    );
                                    if (!overlay) return;
                                    highlighted.add(index);
                                    for (const element of [
                                        overlay,
                                        page(card).querySelector(
                                            '.docs-agent-highlight-cursor'
                                        ),
                                    ].filter(Boolean)) {
                                        const rect =
                                            element.getBoundingClientRect();
                                        if (
                                            rect.left < -1 ||
                                            rect.right >
                                                frame(card).clientWidth + 1 ||
                                            rect.top < -1 ||
                                            rect.bottom >
                                                frame(card).clientHeight + 1
                                        )
                                            failures.push(
                                                `Selection outside ${component}/${index}: ${JSON.stringify(
                                                    rect.toJSON()
                                                )}`
                                            );
                                    }
                                }),
                            16
                        );
                        try {
                            await Promise.all(
                                cards.map((card) =>
                                    page(card).defaultView.simulateAgent(
                                        new (page(
                                            card
                                        ).defaultView.AbortController)().signal
                                    )
                                )
                            );
                        } finally {
                            clearInterval(monitor);
                        }
                        assert(!failures.length, failures[0]);
                        assert(
                            highlighted.size === cards.length,
                            'Every example selected ' + component
                        );
                        for (const [index, card] of cards.entries()) {
                            if (component === 'video') {
                                await until(
                                    () =>
                                        !page(card).querySelector('video')
                                            .seeking,
                                    'restored video seek'
                                );
                                assert(
                                    mediaEvents[index].includes('play') &&
                                        mediaEvents[index].includes('pause') &&
                                        mediaEvents[index].includes('seeked'),
                                    'Play, seek, pause happened ' + index
                                );
                            }
                            const restored = await values(card);
                            assert(
                                restored === initial[index],
                                'Snapshot restored ' +
                                    component +
                                    '/' +
                                    index +
                                    ': ' +
                                    restored +
                                    ' vs ' +
                                    initial[index]
                            );
                            assert(
                                !page(card).querySelector(
                                    '.docs-agent-highlight'
                                ),
                                'Overlay removed'
                            );
                            compare(
                                appearance(card),
                                original[index].styles,
                                component + '/restored/' + index
                            );
                            checkSpace(card, index);
                        }
                        await switchMode(false);
                        cards.forEach((card, index) =>
                            compare(
                                appearance(card),
                                original[index].styles,
                                component + '/HTML/' + index
                            )
                        );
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
                                !page(card).querySelector(
                                    '.docs-agent-highlight'
                                ),
                            'toolbar stop'
                        );
                        assert(
                            frame(card).offsetHeight === original[0].height,
                            'Stable stopping height'
                        );
                        return {
                            component,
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
        if (process.argv.includes('--screenshots')) {
            await evaluate(() => {
                const card = window.mediaChecks.cards[0];
                card.scrollIntoView({ block: 'start' });
                window.scrollBy(0, -100);
            });
            const shot = await call('Page.captureScreenshot', {
                format: 'png',
            });
            await writeFile(
                `/tmp/flowbite-${component}-preview.png`,
                Buffer.from(shot.data, 'base64')
            );
        }
        if (component === 'qr-code') {
            console.log(
                await evaluate(async () => {
                    const { cards, page, until, switchMode, assert } =
                        window.mediaChecks;
                    const input = document.getElementById('qr_code_value');
                    input.value = 'https://example.com/new-code';
                    input.dispatchEvent(new Event('input'));
                    document.querySelector('[data-qr-code-level="H"]').click();
                    await switchMode(true);
                    for (const card of cards) {
                        const [entry] = await page(card)
                            .defaultView.FlowbiteUISDK.createAgent()
                            .query({ kind: 'flowbite-qr-code' });
                        assert(
                            entry.value.payload === input.value &&
                                entry.value.correctionLevel === 'H',
                            'Generator metadata follows mode switch'
                        );
                        assert(
                            page(card)
                                .getElementById('qrcode')
                                .querySelector('svg').outerHTML ===
                                document
                                    .getElementById('qrcode')
                                    .querySelector('svg').outerHTML,
                            'SVG matches generator'
                        );
                        const copy = page(card).querySelector('input');
                        if (copy)
                            assert(
                                copy.value === input.value,
                                'Copy value matches generator'
                            );
                    }
                    await switchMode(false);
                    assert(
                        cards.every(
                            (card) =>
                                page(card).getElementById('qrcode').dataset
                                    .qrValue === input.value
                        ),
                        'Vanilla retains generator value'
                    );
                    return 'QR generator stays synchronized across runtimes.';
                })
            );
        }
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Typography, QR code, and video browser checks passed.');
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
