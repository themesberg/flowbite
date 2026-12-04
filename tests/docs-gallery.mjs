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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-gallery-test-'));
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
    await call('Page.navigate', { url: origin + '/docs/components/gallery/' });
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
                'gallery load'
            );
            const cards = [...document.querySelectorAll('.code-example')];
            assert(cards.length === 7, 'Seven gallery examples');
            const frame = (card) => card.querySelector('.iframe-code');
            const page = (card) => frame(card).contentDocument;
            const rect = (el) => {
                const r = el.getBoundingClientRect();
                return [r.x, r.y, r.width, r.height].map(
                    (n) => Math.round(n * 10) / 10
                );
            };
            const appearance = (doc) => {
                const sdk = doc.querySelector('ui-carousel');
                const native = doc.querySelector('[data-carousel]');
                const active = sdk
                    ? sdk
                          .querySelectorAll('ui-carousel-item')
                          [sdk.api.getPage() - 1]?.querySelector('img')
                    : native?.querySelector(
                          '[data-carousel-item="active"] img'
                      );
                return [...doc.querySelectorAll('img,button')]
                    .filter(
                        (el) =>
                            el.localName !== 'img' ||
                            (!sdk && !native) ||
                            el === active
                    )
                    .map((el) => {
                        const style = doc.defaultView.getComputedStyle(el);
                        return {
                            tag: el.localName,
                            src: el.getAttribute('src'),
                            rect: rect(el),
                            color: style.color,
                            background: style.backgroundColor,
                            border: style.borderColor,
                            radius: style.borderRadius,
                            padding: style.padding,
                            font: style.font,
                        };
                    });
            };
            await until(
                () =>
                    cards.every(
                        (card) =>
                            page(card)?.readyState === 'complete' &&
                            frame(card).clientHeight > 70
                    ),
                'vanilla examples'
            );
            for (const card of cards) {
                const carousel = page(card).querySelector('[data-carousel]');
                if (!carousel) continue;
                const instance = frame(
                    card
                ).contentWindow.FlowbiteInstances.getInstance(
                    'Carousel',
                    carousel.id
                );
                instance.pause();
                carousel.dataset.carousel = 'static';
                instance.slideTo(3);
            }
            await delay(850);
            // The native runtime marks the original default in markup, so select
            // the actual active slide for comparisons after slideTo().
            for (const card of cards) {
                const carousel = page(card).querySelector('[data-carousel]');
                if (!carousel) continue;
                const instance = frame(
                    card
                ).contentWindow.FlowbiteInstances.getInstance(
                    'Carousel',
                    carousel.id
                );
                [...carousel.querySelectorAll('[data-carousel-item]')].forEach(
                    (el, i) =>
                        el.setAttribute(
                            'data-carousel-item',
                            i === instance.getActiveItem().position
                                ? 'active'
                                : ''
                        )
                );
            }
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
            await delay(400);
            cards.forEach((card, index) => {
                assert(
                    Math.abs(frame(card).clientHeight - vanilla[index].height) <
                        2,
                    `Initial height ${index}: ${frame(card).clientHeight}/${
                        vanilla[index].height
                    }`
                );
                assert(
                    JSON.stringify(appearance(page(card))) ===
                        JSON.stringify(vanilla[index].elements),
                    `Image/control styles or geometry changed: ${index}\n${JSON.stringify(
                        {
                            sdk: appearance(page(card)),
                            vanilla: vanilla[index].elements,
                        }
                    )}`
                );
                assert(
                    !card.classList.contains('code-expanded'),
                    `Code expanded: ${index}`
                );
                const carousel = page(card).querySelector('ui-carousel');
                if (carousel)
                    assert(
                        carousel.api.getPage() === 4 &&
                            !carousel.api.isPlaying(),
                        'Selected slide and playback survived the runtime switch'
                    );
            });
            const heights = cards.map((card) => frame(card).clientHeight);
            let reads = 0;
            let filters = 0;
            let slides = 0;
            const changedHeights = [];
            cards.forEach((card) => {
                const doc = page(card);
                const timeout = doc.defaultView.setTimeout.bind(
                    doc.defaultView
                );
                doc.defaultView.setTimeout = (fn, delay, ...args) =>
                    timeout(fn, Math.min(delay || 0, 100), ...args);
                doc.querySelector('ui-toggle-group')?.addEventListener(
                    'valuechange',
                    (event) => {
                        if (event.detail.source === 'agent') filters++;
                    }
                );
                doc.querySelector('ui-carousel')?.addEventListener(
                    'pagechange',
                    (event) => {
                        if (event.detail.source === 'agent') slides++;
                    }
                );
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
            await delay(400);
            assert(filters === 3, `Three category actions: ${filters}`);
            assert(slides === 4, `Four carousel actions: ${slides}`);
            assert(reads >= 7, `Visible selections: ${reads}`);
            assert(
                !changedHeights.length,
                `Unsteady preview heights: ${changedHeights}`
            );
            cards.forEach((card, index) => {
                const doc = page(card);
                assert(
                    !doc.querySelector('.docs-agent-highlight'),
                    `Overlay cleanup: ${index}`
                );
                const carousel = doc.querySelector('ui-carousel');
                if (carousel)
                    assert(
                        carousel.api.getPage() === 4 &&
                            !carousel.api.isPlaying(),
                        'Restored slider state'
                    );
                const group = doc.querySelector('ui-toggle-group');
                if (group)
                    assert(group.value[0] === 'all', 'Restored category');
            });
            const checkFilters = async () => {
                const doc = page(cards[6]);
                const group = doc.querySelector('ui-toggle-group');
                const grid = doc.querySelector('[data-gallery-grid]');
                const height = frame(cards[6]).clientHeight;
                group.querySelector('[value="shoes"] button').click();
                await delay(150);
                const images = [...grid.querySelectorAll('img')].filter(
                    (image) => !image.closest('[hidden]')
                );
                assert(images.length === 2, 'Shoes filter');
                const box = grid.getBoundingClientRect();
                const top = Math.min(
                    ...images.map((image) => image.getBoundingClientRect().top)
                );
                const bottom = Math.max(
                    ...images.map(
                        (image) => image.getBoundingClientRect().bottom
                    )
                );
                assert(
                    Math.abs(top - box.top - (box.bottom - bottom)) < 2,
                    'Equal space around filtered images'
                );
                assert(
                    Math.abs(frame(cards[6]).clientHeight - height) < 2,
                    'Filtering retains height'
                );
                group.querySelector('[value="all"] button').click();
                await delay(100);
            };
            await checkFilters();
            window.galleryChecks = {
                cards,
                frame,
                page,
                appearance,
                until,
                delay,
                assert,
                checkFilters,
            };
            return 'All seven galleries preserve geometry and styles; agent reading, filtering, slider navigation, restoration, and steady preview height passed.';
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
                            checkFilters,
                        } = window.galleryChecks;
                        cards.forEach((card) =>
                            card.dispatchEvent(
                                new CustomEvent('docs:appearance', {
                                    detail: { direction, dark },
                                })
                            )
                        );
                        await delay(350);
                        await checkFilters();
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
                                `Responsive style mismatch: ${index}, ${direction}, dark=${dark}\n${JSON.stringify(
                                    {
                                        sdk: sdk[index],
                                        native: appearance(page(card)),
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
                                `Balanced preview padding: ${index}`
                            );
                            assert(
                                doc.documentElement.scrollWidth <=
                                    frame(card).clientWidth + 1,
                                `No horizontal overflow: ${index}`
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
                        return `Galleries match native styles at ${innerWidth}px, ${direction}, ${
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
    console.log('Gallery browser checks passed.');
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
