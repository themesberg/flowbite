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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-popover-test-'));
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
        url: origin + '/docs/components/popover/',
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
        assert(cards.length === 12, 'Twelve popover examples');
        const frame = (card) => card.querySelector('.iframe-code');
        const page = (card) => frame(card).contentDocument;
        const instances = (card) =>
            ['Popover', 'Dropdown'].flatMap((kind) =>
                Object.values(
                    page(card).defaultView.FlowbiteInstances?.getInstances(
                        kind
                    ) || {}
                )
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
            await delay(150);
        };
        const rect = (el) => {
            const r = el.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(
                (n) => Math.round(n * 10) / 10
            );
        };
        const appearance = (card) =>
            [
                ...page(card).querySelectorAll(
                    '#exampleWrapper button,#exampleWrapper input,#exampleWrapper a,[data-popover]'
                ),
            ].map((el) => {
                const s = page(card).defaultView.getComputedStyle(el);
                return {
                    id: el.id,
                    label: el.textContent.replace(/\s+/g, ' ').trim(),
                    rect: rect(el),
                    color: s.color,
                    background: s.backgroundColor,
                    border: s.borderColor,
                    radius: s.borderRadius,
                    padding: s.padding,
                    font: s.font,
                };
            });
        const checkSpace = (card, index, balanced = false) => {
            const all = instances(card);
            let top = Infinity,
                bottom = -Infinity;
            const wrapper = page(card).getElementById('exampleWrapper');
            // Include the complete original non-floating content (including the password form).
            const content = [...wrapper.children]
                .flatMap((el) =>
                    el.localName === 'flowbite-popover'
                        ? [el.firstElementChild]
                        : [el]
                )
                .filter((el) => !el.hasAttribute('data-popover'));
            for (const node of [
                ...content,
                ...all.filter((i) => i.isVisible()).map((i) => i._targetEl),
            ]) {
                const r = node.getBoundingClientRect();
                top = Math.min(top, r.top);
                bottom = Math.max(bottom, r.bottom);
            }
            for (const item of all.filter((i) => i.isVisible())) {
                const r = item._targetEl.getBoundingClientRect();
                assert(
                    r.top >= 39 && r.bottom <= frame(card).clientHeight - 39,
                    `Vertical clearance ${index} ${
                        item._targetEl.id
                    }: ${JSON.stringify(rect(item._targetEl))}, frame ${
                        frame(card).clientHeight
                    }`
                );
                assert(
                    r.left >= 39 && r.right <= frame(card).clientWidth - 39,
                    `Horizontal clearance ${index} ${
                        item._targetEl.id
                    }: ${JSON.stringify(rect(item._targetEl))}, frame ${
                        frame(card).clientWidth
                    }`
                );
            }
            if (balanced)
                assert(
                    Math.abs(top - (frame(card).clientHeight - bottom)) <= 1,
                    `Balanced padding ${index}: ${top}, ${
                        frame(card).clientHeight - bottom
                    }`
                );
        };
        window.popoverChecks = {
            delay,
            assert,
            until,
            cards,
            frame,
            page,
            instances,
            switchMode,
            appearance,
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
                        instances,
                        switchMode,
                        appearance,
                        checkSpace,
                    } = window.popoverChecks;
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark, theme },
                            })
                        )
                    );
                    await switchMode(false);
                    cards.forEach((card) =>
                        frame(card).dispatchEvent(new Event('docs:resize'))
                    );
                    await delay(150);
                    // Match opened popovers and the company menu for the style/geometry comparison.
                    cards.forEach((card) =>
                        instances(card).forEach((i) => i.show())
                    );
                    await delay(350);
                    cards.forEach((card, index) =>
                        checkSpace(card, index, true)
                    );
                    const originals = cards.map((card) => ({
                        height: frame(card).offsetHeight,
                        styles: appearance(card),
                    }));
                    await switchMode(true);
                    cards.forEach((card, index) => {
                        assert(
                            Math.abs(
                                frame(card).offsetHeight -
                                    originals[index].height
                            ) <= 1,
                            `Mode height ${index}: ${
                                frame(card).offsetHeight
                            } / ${originals[index].height}`
                        );
                        assert(
                            [
                                ...page(card).querySelectorAll(
                                    'flowbite-popover'
                                ),
                            ].every((root) => !root.api.isOpen()),
                            'Popovers start closed'
                        );
                        page(card)
                            .querySelectorAll(
                                'flowbite-popover,flowbite-dropdown'
                            )
                            .forEach((root) => root.api.setOpen(true));
                    });
                    await delay(350);
                    cards.forEach((card, index) => {
                        checkSpace(card, index, true);
                        const styles = appearance(card),
                            before = originals[index].styles;
                        assert(
                            styles.length === before.length,
                            'Native controls preserved ' + index
                        );
                        // The company menu's DOM moves into its adapter; match by id or label.
                        for (const current of styles) {
                            const old =
                                (current.id &&
                                    before.find(
                                        (item) => item.id === current.id
                                    )) ||
                                before.find(
                                    (item) =>
                                        item.label === current.label &&
                                        item.font === current.font
                                );
                            assert(
                                old,
                                'Control preserved ' +
                                    index +
                                    ' ' +
                                    current.label
                            );
                            for (const key of [
                                'color',
                                'background',
                                'border',
                                'radius',
                                'padding',
                                'font',
                            ])
                                assert(
                                    old[key] === current[key],
                                    `Style ${index} ${
                                        current.id || current.label
                                    } ${key}: ${old[key]} / ${current[key]}`
                                );
                            current.rect.forEach((n, j) =>
                                assert(
                                    Math.abs(n - old.rect[j]) <= 1,
                                    `Geometry ${index} ${
                                        current.id || current.label
                                    } axis ${j}: ${current.rect} / ${old.rect}`
                                )
                            );
                        }
                        page(card)
                            .querySelectorAll('flowbite-popover')
                            .forEach((root) => root.api.restore(false));
                    });
                    await delay(100);
                    const events = cards.map(() => []);
                    const heights = cards.map(
                        (card) => frame(card).offsetHeight
                    );
                    const initial = cards.map((card) =>
                        [
                            ...page(card).querySelectorAll(
                                'flowbite-popover,flowbite-dropdown'
                            ),
                        ].map((root) => root.api.isOpen())
                    );
                    cards.forEach((card, index) => {
                        const win = page(card).defaultView;
                        const timeout = win.setTimeout.bind(win);
                        win.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 60), ...args);
                        page(card)
                            .querySelectorAll(
                                'flowbite-popover,flowbite-dropdown'
                            )
                            .forEach((root) => {
                                for (const type of ['openchange', 'action'])
                                    root.addEventListener(type, (event) => {
                                        if (event.target === root)
                                            events[index].push({
                                                label: root.getAttribute(
                                                    'aria-label'
                                                ),
                                                type,
                                                value: event.detail.value,
                                                source: event.detail.source,
                                            });
                                    });
                            });
                    });
                    const failures = [];
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, index) => {
                                if (frame(card).offsetHeight !== heights[index])
                                    failures.push('Height changed ' + index);
                                try {
                                    checkSpace(card, index);
                                } catch (e) {
                                    failures.push(e.message);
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
                    cards.forEach((card, index) => {
                        const states = [
                            ...page(card).querySelectorAll(
                                'flowbite-popover,flowbite-dropdown'
                            ),
                        ].map((root) => root.api.isOpen());
                        assert(
                            JSON.stringify(states) ===
                                JSON.stringify(initial[index]),
                            'Restored state ' + index
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay removed ' + index
                        );
                        page(card)
                            .querySelectorAll('flowbite-popover')
                            .forEach((root) => {
                                const first = events[index].find(
                                    (event) =>
                                        event.label ===
                                            root.getAttribute('aria-label') &&
                                        event.type === 'openchange'
                                );
                                assert(
                                    first?.value === true &&
                                        first.source === 'agent',
                                    'Open first ' + index
                                );
                            });
                    });
                    assert(
                        events[2].some(
                            (event) =>
                                event.type === 'action' &&
                                event.value.label === 'Add to favorites'
                        ),
                        'Nested menu action'
                    );
                    // Stop a live run during opening; the same frame and height survive.
                    const card = cards[0],
                        root = page(card).querySelector('flowbite-popover');
                    const abort = new (frame(
                        card
                    ).contentWindow.AbortController)();
                    root.addEventListener('openchange', () => abort.abort(), {
                        once: true,
                    });
                    await frame(card).contentWindow.simulateAgent(abort.signal);
                    assert(
                        !root.api.isOpen(),
                        'Stopped run restores closed state'
                    );
                    assert(
                        frame(card).offsetHeight === heights[0],
                        'Stopped run height'
                    );
                    return {
                        width: innerWidth,
                        direction,
                        dark,
                        theme,
                        examples: cards.length,
                        actions: events.reduce(
                            (sum, list) => sum + list.length,
                            0
                        ),
                    };
                },
                direction,
                dark,
                theme
            )
        );
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Popover browser checks passed.');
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
