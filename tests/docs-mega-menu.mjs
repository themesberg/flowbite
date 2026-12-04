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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-mega-menu-test-'));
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
    await call('Page.navigate', {
        url: origin + '/docs/components/mega-menu/',
    });
    await evaluate(async () => {
        const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
            'mega menu load'
        );
        const cards = [...document.querySelectorAll('.code-example')];
        if (cards.length !== 5)
            throw new Error('Expected five mega menu examples');
        const frame = (card) => card.querySelector('.iframe-code');
        const page = (card) => frame(card).contentDocument;
        const parts = (card) => {
            const doc = page(card),
                nav = doc.querySelector('#exampleWrapper nav');
            const toggle = nav.querySelector(
                '[data-mega-menu-navigation-toggle], [data-collapse-toggle]'
            );
            const navigation = doc.getElementById(
                toggle.dataset.megaMenuNavigationToggle ||
                    toggle.dataset.collapseToggle
            );
            const trigger = navigation.querySelector(
                '[data-mega-menu-toggle], [data-dropdown-toggle], [data-collapse-toggle]'
            );
            const panel = doc.getElementById(
                trigger.dataset.megaMenuToggle ||
                    trigger.dataset.dropdownToggle ||
                    trigger.dataset.collapseToggle
            );
            return { nav, toggle, navigation, trigger, panel };
        };
        const open = async () => {
            for (const card of cards) {
                const { toggle, navigation, trigger, panel } = parts(card);
                if (
                    toggle.getClientRects().length &&
                    navigation.classList.contains('hidden')
                )
                    toggle.click();
                if (panel.classList.contains('hidden')) trigger.click();
                frame(card).dispatchEvent(new Event('docs:resize'));
            }
            await delay(250);
        };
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
                'runtime switch'
            );
            await delay(100);
        };
        const appearance = (card) =>
            [
                ...parts(card).nav.querySelectorAll(
                    'div,ul,li,a,button,span,p,img,svg'
                ),
            ].map((el) => {
                const style = page(card).defaultView.getComputedStyle(el);
                const box = el.getBoundingClientRect();
                return {
                    tag: el.matches('a button') ? 'span' : el.localName,
                    rect: [box.x, box.y, box.width, box.height].map(
                        (n) => Math.round(n * 10) / 10
                    ),
                    color: style.color,
                    background: style.backgroundColor,
                    radius: style.borderRadius,
                    border: style.borderColor,
                    padding: style.padding,
                    font: style.font,
                };
            });
        window.megaMenuChecks = {
            cards,
            frame,
            page,
            parts,
            open,
            switchMode,
            appearance,
            delay,
            until,
        };
    });
    for (const [width, direction, dark] of [
        [1920, 'ltr', false],
        [390, 'ltr', false],
        [390, 'rtl', true],
        [1024, 'ltr', true],
        [1920, 'rtl', true],
    ]) {
        await call('Emulation.setDeviceMetricsOverride', {
            width,
            height: 900,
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
                        parts,
                        open,
                        switchMode,
                        appearance,
                        delay,
                        until,
                    } = window.megaMenuChecks;
                    const assert = (ok, message) => {
                        if (!ok) throw new Error(message);
                    };
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark },
                            })
                        )
                    );
                    await switchMode(false);
                    await open();
                    const native = cards.map((card) => ({
                        height: frame(card).clientHeight,
                        elements: appearance(card),
                    }));
                    await switchMode(true);
                    cards.forEach((card, index) => {
                        assert(
                            frame(card).clientHeight === native[index].height,
                            `Height changed at SDK switch: ${index}: ${
                                frame(card).clientHeight
                            } vs ${native[index].height}`
                        );
                        assert(
                            !page(card)
                                .querySelector('flowbite-mega-menu')
                                .api.isOpen(),
                            `Menu ${index} starts closed`
                        );
                        assert(
                            !card.classList.contains('code-expanded'),
                            `Code ${index} remains collapsed`
                        );
                    });
                    await open();
                    cards.forEach((card, index) => {
                        const elements = appearance(card);
                        const differences = elements.flatMap((item, i) =>
                            JSON.stringify(item) ===
                            JSON.stringify(native[index].elements[i])
                                ? []
                                : [
                                      {
                                          i,
                                          sdk: item,
                                          native: native[index].elements[i],
                                      },
                                  ]
                        );
                        assert(
                            !differences.length,
                            `Native styling mismatch: ${index} at ${innerWidth}px ${direction}: ${JSON.stringify(
                                differences.slice(0, 4)
                            )}`
                        );
                        assert(
                            elements.length === native[index].elements.length,
                            'Same number of styled elements'
                        );
                        const { nav, panel } = parts(card);
                        const top = nav.getBoundingClientRect().top;
                        const bottom = Math.max(
                            nav.getBoundingClientRect().bottom,
                            panel.getBoundingClientRect().bottom
                        );
                        assert(
                            Math.abs(top) <= 1 &&
                                Math.abs(
                                    frame(card).clientHeight - bottom - 40
                                ) <= 2,
                            `Navbar at top with menu clearance below: ${index} top=${top} bottom=${
                                frame(card).clientHeight - bottom
                            }`
                        );
                        assert(
                            page(card).documentElement.scrollWidth <=
                                frame(card).clientWidth,
                            `No horizontal overflow: ${index}`
                        );
                        const box = panel.getBoundingClientRect();
                        assert(
                            box.left >= -1 &&
                                box.right <= frame(card).clientWidth + 1,
                            `Menu fits width: ${index} left=${box.left} right=${box.right}`
                        );
                        page(card)
                            .querySelector('flowbite-mega-menu')
                            .api.restore(false, false);
                    });
                    const events = cards.map(() => []),
                        heights = cards.map((card) => frame(card).clientHeight);
                    let highlights = 0;
                    cards.forEach((card, index) => {
                        const doc = page(card),
                            root = doc.querySelector('flowbite-mega-menu');
                        const timeout = doc.defaultView.setTimeout.bind(
                            doc.defaultView
                        );
                        doc.defaultView.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 100), ...args);
                        for (const type of [
                            'openchange',
                            'navigationopenchange',
                            'action',
                        ])
                            root.addEventListener(type, (event) => {
                                if (event.detail.source === 'agent')
                                    events[index].push([
                                        type,
                                        event.detail.value,
                                    ]);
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
                    const changes = [];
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
                        `Stable simulation heights: ${changes}`
                    );
                    cards.forEach((card, index) => {
                        const root =
                            page(card).querySelector('flowbite-mega-menu');
                        const mobile =
                            parts(card).toggle.getClientRects().length > 0;
                        assert(
                            events[index][0]?.[0] ===
                                (mobile
                                    ? 'navigationopenchange'
                                    : 'openchange') &&
                                events[index][0]?.[1] === true,
                            `First action opens: ${index}: ${JSON.stringify(
                                events[index]
                            )}`
                        );
                        assert(
                            events[index].filter(([type]) => type === 'action')
                                .length === 1,
                            `One real link selection: ${index}`
                        );
                        assert(
                            !root.api.isOpen() && !root.api.isNavigationOpen(),
                            `State restored: ${index}`
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            `Overlay removed: ${index}`
                        );
                    });
                    assert(highlights >= 5, 'Visible selection overlays');
                    return `All five mega menus: native styles, mobile navigation, link actions, no top padding, menu clearance, and stable heights passed at ${innerWidth}px ${direction} ${
                        dark ? 'dark' : 'light'
                    }.`;
                },
                direction,
                dark
            )
        );
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Mega menu browser checks passed.');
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
