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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-navbar-test-'));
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
    await call('Page.navigate', { url: origin + '/docs/components/navbar/' });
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
            'navbar page'
        );
        const cards = [...document.querySelectorAll('.code-example')];
        assert(cards.length === 12, 'Twelve navbar examples');
        const frame = (card) => card.querySelector('.iframe-code');
        const page = (card) => frame(card).contentDocument;
        const nav = (card) =>
            page(card).querySelector(
                '#exampleWrapper header, #exampleWrapper nav'
            );
        const dropdowns = (card) =>
            Object.values(
                page(card).defaultView.FlowbiteInstances?.getInstances(
                    'Dropdown'
                ) || {}
            );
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
        const open = async () => {
            for (const card of cards) {
                const root = page(card).querySelector('flowbite-navbar');
                if (root) {
                    const menus = root.api.getMenus();
                    for (const menu of [
                        ...menus.filter((m) => m.kind === 'navigation'),
                        ...menus.filter((m) => m.kind !== 'navigation'),
                    ]) {
                        if (
                            root.api.getMenus().find((m) => m.id === menu.id)
                                .available
                        )
                            root.api.setOpen(menu.id, true);
                    }
                } else {
                    for (const trigger of nav(card).querySelectorAll(
                        '[data-collapse-toggle]'
                    )) {
                        const panel = page(card).getElementById(
                            trigger.dataset.collapseToggle
                        );
                        if (
                            trigger.getClientRects().length &&
                            panel.classList.contains('hidden')
                        )
                            trigger.click();
                    }
                    for (const dropdown of dropdowns(card))
                        if (dropdown._triggerEl.getClientRects().length)
                            dropdown.show();
                }
                frame(card).dispatchEvent(new Event('docs:resize'));
            }
            await delay(150);
        };
        const appearance = (card) =>
            [
                nav(card),
                ...nav(card).querySelectorAll(
                    'div,ul,li,a,button,span,p,img,svg,input,label,header,nav'
                ),
            ].map((el) => {
                const r = el.getBoundingClientRect(),
                    s = page(card).defaultView.getComputedStyle(el);
                return {
                    tag: el.localName,
                    rect: [r.x, r.y, r.width, r.height].map(
                        (n) => Math.round(n * 10) / 10
                    ),
                    color: s.color,
                    background: s.backgroundColor,
                    border: s.borderColor,
                    radius: s.borderRadius,
                    padding: s.padding,
                    font: s.font,
                };
            });
        window.navbarChecks = {
            cards,
            frame,
            page,
            nav,
            dropdowns,
            switchMode,
            open,
            appearance,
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
                        nav,
                        dropdowns,
                        switchMode,
                        open,
                        appearance,
                        delay,
                        until,
                        assert,
                    } = window.navbarChecks;
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark, theme },
                            })
                        )
                    );
                    await switchMode(false);
                    await open();
                    const native = cards.map(appearance),
                        heights = cards.map((card) => frame(card).clientHeight);
                    if (innerWidth === 1920)
                        assert(
                            heights[0] === 360,
                            'Compact desktop navbar preview'
                        );
                    await switchMode(true);
                    cards.forEach((card, i) => {
                        assert(
                            page(card)
                                .querySelector('flowbite-navbar')
                                .api.getMenus()
                                .every((m) => !m.open),
                            'Starts closed ' + i
                        );
                        assert(
                            !card.classList.contains('code-expanded'),
                            'Code stays collapsed'
                        );
                        assert(
                            frame(card).clientHeight === heights[i],
                            `Stable switch height ${i}: ${
                                frame(card).clientHeight
                            }/${heights[i]}`
                        );
                    });
                    await open();
                    cards.forEach((card, i) => {
                        const actual = appearance(card),
                            expected = native[i];
                        assert(
                            actual.length === expected.length,
                            `Native elements ${i}: ${actual.length}/${expected.length}`
                        );
                        const differences = actual.flatMap((el, k) =>
                            JSON.stringify(el) === JSON.stringify(expected[k])
                                ? []
                                : [{ k, actual: el, expected: expected[k] }]
                        );
                        assert(
                            !differences.length,
                            `Native appearance ${i} ${innerWidth}: ${JSON.stringify(
                                differences.slice(0, 3)
                            )}`
                        );
                        assert(
                            nav(card).getBoundingClientRect().top === 0,
                            'Navbar at top ' + i
                        );
                        assert(
                            parseFloat(
                                page(card).defaultView.getComputedStyle(
                                    page(card).body
                                ).paddingTop
                            ) === 0,
                            'No top padding ' + i
                        );
                        assert(
                            page(card).documentElement.scrollWidth <=
                                frame(card).clientWidth,
                            'No horizontal overflow ' + i
                        );
                        const bottom = Math.max(
                            nav(card).getBoundingClientRect().bottom,
                            ...dropdowns(card)
                                .filter((d) => d.isVisible())
                                .map(
                                    (d) =>
                                        d._targetEl.getBoundingClientRect()
                                            .bottom
                                )
                        );
                        assert(
                            frame(card).clientHeight - bottom >= 39,
                            `Menu clearance ${i}: ${
                                frame(card).clientHeight - bottom
                            }`
                        );
                        const root =
                            page(card).querySelector('flowbite-navbar');
                        root.api.restore(
                            root.api
                                .getMenus()
                                .map((m) => ({ ...m, open: false })),
                            root.api.getFields()
                        );
                    });
                    const events = cards.map(() => []),
                        changes = [];
                    let highlights = 0;
                    cards.forEach((card, i) => {
                        const doc = page(card),
                            root = doc.querySelector('flowbite-navbar');
                        const timeout = doc.defaultView.setTimeout.bind(
                            doc.defaultView
                        );
                        doc.defaultView.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 70), ...args);
                        for (const type of [
                            'openchange',
                            'action',
                            'valuechange',
                        ])
                            root.addEventListener(type, (event) => {
                                if (event.detail.source === 'agent')
                                    events[i].push([type, event.detail.value]);
                            });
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
                    assert(
                        !changes.length,
                        'No simulation height shifts ' + changes
                    );
                    assert(highlights >= 12, 'Agent overlays visible');
                    cards.forEach((card, i) => {
                        const root =
                            page(card).querySelector('flowbite-navbar');
                        const opening = events[i].filter(
                            ([type]) => type === 'openchange'
                        );
                        if (opening.length)
                            assert(
                                opening[0][1].open === true,
                                'Open first ' + i
                            );
                        assert(
                            new Set(
                                events[i]
                                    .filter(([type]) => type === 'action')
                                    .map(([, item]) => item.value)
                            ).size === 3,
                            'Three distinct menu selections ' + i
                        );
                        if (i === 5)
                            assert(
                                events[i].some(
                                    ([type, value]) =>
                                        type === 'valuechange' &&
                                        value.value === 'Flowbite components'
                                ),
                                'Search entered'
                            );
                        if (i === 2)
                            assert(
                                events[i].some(
                                    ([type, value]) =>
                                        type === 'action' &&
                                        value.value === 'overview'
                                ),
                                'Nested menu action'
                            );
                        assert(
                            root.api.getMenus().every((m) => !m.open),
                            'Menu state restored ' + i
                        );
                        assert(
                            root.api.getFields().every((f) => f.value === ''),
                            'Search restored ' + i
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay removed ' + i
                        );
                    });
                    return `All 12 navbars preserve native layout, top placement, menu clearance, and stable heights at ${innerWidth}px ${direction} ${
                        dark ? 'dark' : 'light'
                    } ${theme}.`;
                },
                direction,
                dark,
                theme
            )
        );
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Navbar browser checks passed.');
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
