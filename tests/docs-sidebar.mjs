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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-sidebar-test-'));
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
        url: origin + '/docs/components/sidebar/',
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
        assert(cards.length === 7, 'Seven sidebar examples');
        const frame = (card) => card.querySelector('.iframe-code'),
            page = (card) => frame(card).contentDocument;
        const root = (card) => page(card).querySelector('flowbite-sidebar');
        const instances = (card, type) =>
            Object.values(
                page(card).defaultView.FlowbiteInstances?.getInstances(type) ||
                    {}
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
            if (!sdk)
                cards.forEach((card) => {
                    instances(card, 'Dropdown')
                        .filter((instance) => instance.isVisible())
                        .forEach((instance) => instance.hide());
                    instances(card, 'Drawer')
                        .filter((instance) => instance.isVisible())
                        .forEach((instance) => instance.hide());
                });
            await delay(350);
        };
        const appearance = (card) => {
            const doc = page(card),
                win = doc.defaultView;
            return [
                ...doc.querySelectorAll(
                    '#exampleWrapper aside, #drawer-navigation, #exampleWrapper nav, #exampleWrapper ul, #exampleWrapper li, #exampleWrapper a, #exampleWrapper button, #exampleWrapper img, #exampleWrapper svg, #exampleWrapper p, #exampleWrapper h3, #exampleWrapper span'
                ),
            ].map((el) => {
                const r = el.getBoundingClientRect(),
                    s = win.getComputedStyle(el);
                return {
                    rect: [r.x, r.y, r.width, r.height].map(
                        (n) => Math.round(n * 10) / 10
                    ),
                    color: s.color,
                    bg: s.backgroundColor,
                    font: s.font,
                    padding: s.padding,
                    radius: s.borderRadius,
                    border: s.borderColor,
                };
            });
        };
        const compare = (actual, before, label) => {
            assert(actual.length === before.length, label + ' element count');
            actual.forEach((current, i) => {
                const old = before[i];
                for (const key of Object.keys(current).filter(
                    (key) => key !== 'rect'
                ))
                    assert(
                        old[key] === current[key],
                        `${label} ${i} ${key}: ${old[key]} / ${current[key]}`
                    );
                current.rect.forEach((n, j) =>
                    assert(
                        Math.abs(n - old.rect[j]) <= 1,
                        `${label} element ${i} axis ${j}: ${current.rect} / ${old.rect}`
                    )
                );
            });
        };
        const openAll = async () => {
            for (const [i, card] of cards.entries()) {
                const host = root(card),
                    doc = page(card);
                if (host) {
                    host.api.setOpen(true);
                    for (const menu of host.api.getMenus())
                        if (menu.available) host.api.setMenuOpen(menu.id, true);
                } else {
                    if (frame(card).clientWidth < 640 || i === 6)
                        instances(card, 'Drawer').forEach((instance) =>
                            instance.show()
                        );
                    doc.querySelectorAll('[data-collapse-toggle]').forEach(
                        (trigger) => trigger.click()
                    );
                    doc.querySelectorAll('[data-dropdown-toggle]').forEach(
                        (trigger) => trigger.click()
                    );
                }
            }
            await delay(400);
        };
        window.sidebarChecks = {
            delay,
            assert,
            until,
            cards,
            frame,
            page,
            root,
            switchMode,
            appearance,
            compare,
            openAll,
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
                        root,
                        switchMode,
                        appearance,
                        compare,
                        openAll,
                    } = window.sidebarChecks;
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
                        style: appearance(card),
                    }));
                    await openAll();
                    const opened = cards.map(appearance);
                    await switchMode(true);
                    cards.forEach((card, i) => {
                        assert(
                            frame(card).offsetHeight === originals[i].height,
                            `Same iframe height ${i}`
                        );
                        compare(
                            appearance(card),
                            originals[i].style,
                            `Initial ${i}`
                        );
                        assert(
                            page(card).documentElement.scrollWidth <=
                                frame(card).clientWidth,
                            `No horizontal overflow ${i}`
                        );
                        const panel = root(card).querySelector(
                            '[data-sidebar-panel]'
                        );
                        assert(
                            panel.getBoundingClientRect().top === 0,
                            `Sidebar flush with top ${i}`
                        );
                        if (i < 6)
                            assert(
                                page(card).defaultView.getComputedStyle(
                                    page(card).body
                                ).paddingTop === '0px',
                                `No extra top padding ${i}`
                            );
                        const current = root(card).api.getState();
                        assert(
                            current.persistent ===
                                (frame(card).clientWidth >= 640 && i !== 6),
                            `Responsive state ${i}`
                        );
                        assert(
                            current.open === current.persistent,
                            `Initial open state ${i}`
                        );
                    });
                    const initial = cards.map((card) =>
                        root(card).api.getState()
                    );
                    await openAll();
                    cards.forEach((card, i) =>
                        compare(appearance(card), opened[i], `Expanded ${i}`)
                    );
                    cards.forEach((card, i) =>
                        root(card).api.restore(initial[i])
                    );
                    await delay(350);
                    const events = cards.map(() => []),
                        seen = cards.map(() => 0),
                        failures = [];
                    cards.forEach((card, i) => {
                        const win = page(card).defaultView,
                            timeout = win.setTimeout.bind(win);
                        win.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 90), ...args);
                        for (const type of [
                            'openchange',
                            'menuchange',
                            'action',
                            'dismiss',
                        ])
                            root(card).addEventListener(type, (event) => {
                                if (event.detail.source === 'agent')
                                    events[i].push([type, event.detail.value]);
                            });
                    });
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, i) => {
                                if (
                                    frame(card).offsetHeight !==
                                    originals[i].height
                                )
                                    failures.push('Height changed ' + i);
                                if (
                                    page(card).documentElement.scrollWidth >
                                    frame(card).clientWidth
                                )
                                    failures.push('Horizontal overflow ' + i);
                                const overlay = page(card).querySelector(
                                    '.docs-agent-highlight'
                                );
                                if (overlay && !overlay.hidden) {
                                    seen[i]++;
                                    const cursor = overlay
                                        .querySelector(
                                            '.docs-agent-highlight-cursor'
                                        )
                                        .getBoundingClientRect();
                                    if (
                                        cursor.top < 0 ||
                                        cursor.bottom >
                                            frame(card).clientHeight + 1 ||
                                        cursor.left < 0 ||
                                        cursor.right >
                                            frame(card).clientWidth + 1
                                    )
                                        failures.push(
                                            `Cursor outside preview ${i}: ${cursor.x} ${cursor.y} ${cursor.width} ${cursor.height}`
                                        );
                                }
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
                    await delay(350);
                    cards.forEach((card, i) => {
                        assert(seen[i] > 0, 'Selection visible ' + i);
                        if (!initial[i].persistent)
                            assert(
                                JSON.stringify(events[i][0]) ===
                                    JSON.stringify(['openchange', true]),
                                'Open first ' + i
                            );
                        const actions = events[i]
                            .filter(([type]) => type === 'action')
                            .map(([, value]) => value.value);
                        assert(
                            actions.includes('inbox') &&
                                actions.includes('users'),
                            'Navigation choices ' + i
                        );
                        if (i === 5)
                            assert(
                                actions.includes('user-settings') &&
                                    actions.includes('user-earnings'),
                                'User menu choices'
                            );
                        if (i === 3)
                            assert(
                                events[i].some(([type]) => type === 'dismiss'),
                                'Dismissed CTA'
                            );
                        assert(
                            JSON.stringify(root(card).api.getState()) ===
                                JSON.stringify(initial[i]),
                            'Restored state ' + i
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Removed overlay ' + i
                        );
                        assert(
                            !page(card).querySelector('[drawer-backdrop]'),
                            'Removed backdrop ' + i
                        );
                        assert(
                            !page(card).body.classList.contains(
                                'overflow-hidden'
                            ),
                            'Restored scrolling ' + i
                        );
                        compare(
                            appearance(card),
                            originals[i].style,
                            `After replay ${i}`
                        );
                    });
                    await switchMode(false);
                    const card = cards[6];
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            root(card)?.api.getState().open &&
                            !card.querySelector('.docs-agent-preview-pending'),
                        'toolbar opens drawer'
                    );
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            card
                                .querySelector('.toggle-agents')
                                .getAttribute('aria-pressed') === 'false',
                        'toolbar stop'
                    );
                    await delay(350);
                    assert(
                        !root(card).api.getState().open,
                        'Stop restores drawer'
                    );
                    assert(
                        !page(card).querySelector('[drawer-backdrop]'),
                        'Stop removes backdrop'
                    );
                    assert(
                        frame(card).offsetHeight === originals[6].height,
                        'Stop preserves height'
                    );
                    return {
                        width: innerWidth,
                        direction,
                        dark,
                        theme,
                        examples: 7,
                    };
                },
                direction,
                dark,
                theme
            )
        );
    }
    // Resize an open mobile drawer in the same runtime; desktop must release the scroll lock.
    await call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await evaluate(async () => {
        const { cards, switchMode, root, delay } = window.sidebarChecks;
        await switchMode(true);
        root(cards[0]).api.setOpen(true);
        await delay(350);
    });
    await call('Emulation.setDeviceMetricsOverride', {
        width: 1920,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await evaluate(async () => {
        const { cards, root, page, delay, assert } = window.sidebarChecks;
        await delay(350);
        const state = root(cards[0]).api.getState();
        assert(
            state.persistent && state.open,
            'Desktop stays open after resize'
        );
        assert(
            !page(cards[0]).querySelector('[drawer-backdrop]'),
            'Resize removes backdrop'
        );
        assert(
            !page(cards[0]).body.classList.contains('overflow-hidden'),
            'Resize restores scrolling'
        );
        assert(
            !root(cards[0])
                .querySelector('[data-sidebar-panel]')
                .hasAttribute('inert'),
            'Desktop navigation remains available'
        );
    });
    await call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await evaluate(async () => {
        const { cards, root, frame, delay, assert } = window.sidebarChecks;
        await delay(350);
        assert(!root(cards[0]).api.getState().open, 'Mobile resets closed');
        const card = cards[1];
        card.scrollIntoView({ block: 'center' });
        frame(card).focus();
        root(card).querySelector('[data-sidebar-toggle]').focus();
    });
    const key = async (key, code = key, virtual = 13, text) => {
        await call('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key,
            code,
            windowsVirtualKeyCode: virtual,
            ...(text ? { text } : {}),
        });
        await call('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key,
            code,
            windowsVirtualKeyCode: virtual,
        });
    };
    await key('Enter', 'Enter', 13, '\r');
    await evaluate(async () => {
        const { cards, root, delay, assert } = window.sidebarChecks;
        await delay(350);
        assert(root(cards[1]).api.getState().open, 'Keyboard opens drawer');
        root(cards[1]).querySelector('[data-sidebar-menu-toggle]').focus();
    });
    await key('ArrowDown', 'ArrowDown', 40);
    await evaluate(() => {
        const { cards, root, page, assert } = window.sidebarChecks;
        assert(
            root(cards[1]).api.getMenus()[0].open,
            'Keyboard expands submenu'
        );
        assert(
            page(cards[1]).activeElement.dataset.sidebarItem ===
                'ecommerce-products',
            'Keyboard enters submenu'
        );
    });
    await key('Escape', 'Escape', 27);
    await evaluate(() => {
        const { cards, root, assert } = window.sidebarChecks;
        assert(
            !root(cards[1]).api.getMenus()[0].open &&
                root(cards[1]).api.getState().open,
            'Escape closes submenu first'
        );
    });
    await key('Escape', 'Escape', 27);
    await evaluate(() => {
        const { cards, root, page, assert } = window.sidebarChecks;
        assert(!root(cards[1]).api.getState().open, 'Escape closes drawer');
        assert(
            page(cards[1]).activeElement.hasAttribute('data-sidebar-toggle'),
            'Escape restores focus'
        );
    });
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Sidebar browser checks passed.');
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
