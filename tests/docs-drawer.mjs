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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-drawer-test-'));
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
        width: 1440,
        height: 900,
        deviceScaleFactor: 1,
        mobile: false,
    });
    await call('Page.navigate', { url: origin + '/docs/components/drawer/' });
    console.log(
        JSON.stringify(
            await evaluate(async () => {
                const delay = (ms) =>
                    new Promise((resolve) => setTimeout(resolve, ms));
                const until = async (condition, name, timeout = 20000) => {
                    const start = performance.now();
                    while (!condition()) {
                        if (performance.now() - start > timeout)
                            throw new Error('Timed out: ' + name);
                        await delay(25);
                    }
                };
                const assert = (condition, name) => {
                    if (!condition) throw new Error(name);
                };
                await until(
                    () =>
                        document.readyState === 'complete' &&
                        document
                            .querySelector('[data-toggle-html-code]')
                            ?.classList.contains('!bg-neutral-tertiary'),
                    'documentation ready'
                );
                const cards = [...document.querySelectorAll('.code-example')];
                const frame = (card) => card.querySelector('.iframe-code');
                const doc = (card) => frame(card).contentDocument;
                const box = (el) => {
                    const r = el.getBoundingClientRect();
                    return { x: r.x, y: r.y, width: r.width, height: r.height };
                };
                assert(cards.length === 13, 'All 13 examples');
                await until(
                    () =>
                        cards.every(
                            (card) =>
                                frame(card).offsetHeight > 0 &&
                                doc(card)?.readyState === 'complete'
                        ),
                    'vanilla examples ready'
                );
                await delay(700);
                const original = cards.map((card) => {
                    const page = doc(card);
                    const panel = page.getElementById(
                        page.querySelector('[data-drawer-show]').dataset
                            .drawerShow
                    );
                    return {
                        panel: box(panel),
                        height: frame(card).offsetHeight,
                        fields: [
                            ...panel.querySelectorAll('input,textarea'),
                        ].map(box),
                    };
                });
                cards.forEach((card) =>
                    card.querySelector('[data-toggle-agentic-code]').click()
                );
                await until(
                    () =>
                        cards.every(
                            (card) =>
                                typeof frame(card).contentWindow
                                    .simulateAgent === 'function'
                        ),
                    'SDK examples ready'
                );
                cards.forEach((card, index) => {
                    const drawer = doc(card).querySelector('ui-drawer');
                    assert(
                        !drawer.api.isOpen(),
                        'Agentic drawer starts closed: ' + index
                    );
                    drawer.api.setOpen(true);
                    if (drawer.hasAttribute('snap-points'))
                        drawer.api.setSnapPoint('content');
                });
                await delay(1000);
                const geometry = cards.map((card, index) => {
                    const panel = doc(card).querySelector('ui-drawer-content');
                    return {
                        index,
                        original: original[index],
                        sdk: {
                            panel: box(panel),
                            height: frame(card).offsetHeight,
                            fields: [
                                ...panel.querySelectorAll('input,textarea'),
                            ].map(box),
                        },
                        snapshot: null,
                    };
                });
                window.drawerChecks = {
                    cards,
                    frame,
                    doc,
                    box,
                    delay,
                    until,
                    assert,
                    original,
                };
                for (const row of geometry) {
                    assert(
                        JSON.stringify(row.original) ===
                            JSON.stringify(row.sdk),
                        'Original drawer geometry: ' + row.index
                    );
                }
                cards.forEach((card) =>
                    doc(card).querySelector('ui-drawer').api.setOpen(false)
                );
                return 'All 13 agentic drawers start closed and retain their original open geometry.';
            }),
            null,
            2
        )
    );
    console.log(
        JSON.stringify(
            await evaluate(async () => {
                const { cards, frame, doc, delay, until, assert, original } =
                    window.drawerChecks;
                const events = cards.map(() => []);
                const eventCalendar = doc(cards[3]).querySelector(
                    'flowbite-datepicker'
                );
                eventCalendar.api.setMonth('2030-07');
                cards.forEach((card, index) => {
                    const page = doc(card);
                    page.querySelectorAll(
                        'ui-drawer, ui-collapsible, ui-input, ui-textarea, ui-button, flowbite-datepicker'
                    ).forEach((element) => {
                        for (const type of [
                            'openchange',
                            'snappointchange',
                            'valuechange',
                            'action',
                        ])
                            element.addEventListener(type, (event) =>
                                events[index].push({
                                    type,
                                    component: element.localName,
                                    value: event.detail?.value,
                                    source: event.detail?.source,
                                })
                            );
                    });
                });
                const heights = cards.map(() => []);
                let sampling = true;
                const sample = () => {
                    cards.forEach((card, i) =>
                        heights[i].push(frame(card).offsetHeight)
                    );
                    if (sampling) requestAnimationFrame(sample);
                };
                sample();
                cards.forEach((card) =>
                    card.querySelector('.toggle-agents').click()
                );
                await until(
                    () =>
                        cards.every(
                            (card) =>
                                card
                                    .querySelector('.toggle-agents')
                                    .getAttribute('aria-pressed') === 'false'
                        ),
                    'simulations complete',
                    40000
                );
                sampling = false;
                assert(
                    eventCalendar.api.getMonth() === '2030-07',
                    'Event calendar restores its original visible month'
                );
                assert(
                    events[3].some(
                        (event) =>
                            event.component === 'flowbite-datepicker' &&
                            event.type === 'valuechange' &&
                            event.source === 'agent' &&
                            event.value
                    ),
                    'Agent selects an event date'
                );
                const results = cards.map((card, index) => {
                    const page = doc(card);
                    const drawer = page.querySelector('ui-drawer');
                    assert(
                        !drawer.api.isOpen(),
                        'Drawer restored closed: ' + index
                    );
                    assert(
                        !page.querySelector('.docs-agent-highlight'),
                        'Overlay cleaned: ' + index
                    );
                    assert(
                        [...page.querySelectorAll('input,textarea')].every(
                            (input) => input.value === ''
                        ),
                        'Fields restored: ' + index
                    );
                    assert(
                        !page.querySelector('ui-collapsible')?.api.isOpen(),
                        'Navigation restored: ' + index
                    );
                    assert(
                        heights[index].every(
                            (height) => height === original[index].height
                        ),
                        'Stable preview height: ' +
                            index +
                            ' ' +
                            JSON.stringify([...new Set(heights[index])]) +
                            ' original ' +
                            original[index].height
                    );
                    assert(
                        events[index].some(
                            (event) =>
                                event.component === 'ui-drawer' &&
                                event.source === 'agent'
                        ),
                        'Actual SDK drawer actions: ' + index
                    );
                    const first = events[index].find(
                        (event) =>
                            event.component === 'ui-drawer' &&
                            event.source === 'agent'
                    );
                    assert(
                        first?.type === 'openchange' && first.value === true,
                        'First drawer action opens it: ' + index
                    );
                    return {
                        index,
                        agentActions: events[index].filter(
                            (event) => event.source === 'agent'
                        ).length,
                    };
                });
                return results;
            }),
            null,
            2
        )
    );
    console.log(
        await evaluate(async () => {
            const { cards, frame, doc, delay, until, assert } =
                window.drawerChecks;
            const card = cards[2];
            const page = doc(card);
            const field = page.querySelector('ui-input');
            const textarea = page.querySelector('ui-textarea');
            // Starting from a manually opened drawer must preserve the draft
            // and must not add a close/reopen cycle before interacting.
            page.querySelector('ui-drawer').api.setOpen(true);
            field.api.setValue('Draft email');
            textarea.api.setValue('Keep this message');
            card.querySelector('.toggle-agents').click();
            await until(
                () => field.api.getValue() !== 'Draft email',
                'form filled by agent'
            );
            card.querySelector('.toggle-agents').click();
            await until(
                () => !page.querySelector('.docs-agent-highlight'),
                'canceled preview cleaned'
            );
            assert(
                field.api.getValue() === 'Draft email' &&
                    textarea.api.getValue() === 'Keep this message',
                'Cancel restores existing draft'
            );
            assert(
                page.querySelector('ui-drawer').api.isOpen(),
                'Cancel restores open drawer'
            );

            card.querySelector('.toggle-agents').click();
            await until(
                () => page.querySelector('.docs-agent-highlight:not([hidden])'),
                'replay started'
            );
            page.querySelector('ui-drawer-content').dispatchEvent(
                new (frame(card).contentWindow.KeyboardEvent)('keydown', {
                    key: 'Escape',
                    bubbles: true,
                    cancelable: true,
                })
            );
            await delay(800);
            assert(
                !page.querySelector('ui-drawer').api.isOpen(),
                'Escape overrides the simulation'
            );
            assert(
                card
                    .querySelector('.toggle-agents')
                    .getAttribute('aria-pressed') === 'false',
                'Escape stops preview'
            );
            card.querySelector('.toggle-agents').click();
            await until(
                () => page.querySelector('ui-drawer').api.isOpen(),
                'previously closed drawer opens'
            );
            card.querySelector('.toggle-agents').click();
            await delay(800);
            assert(
                !page.querySelector('ui-drawer').api.isOpen(),
                'Cancel restores initially closed drawer'
            );
            assert(
                field.api.getValue() === 'Draft email',
                'Draft survives repeated playback'
            );
            return 'Cancellation restores drafts and open/closed state; Escape takes over.';
        })
    );

    await call('Emulation.setDeviceMetricsOverride', {
        width: 390,
        height: 844,
        deviceScaleFactor: 1,
        mobile: false,
    });
    for (const theme of [
        'modern',
        'minimal',
        'enterprise',
        'playful',
        'mono',
    ]) {
        for (const dark of [false, true]) {
            console.log(
                await evaluate(
                    async (theme, dark) => {
                        const { cards, frame, doc, box, delay, until, assert } =
                            window.drawerChecks;
                        cards.forEach((card) =>
                            card
                                .querySelector('[data-toggle-html-code]')
                                .click()
                        );
                        await until(
                            () =>
                                cards.every(
                                    (card) =>
                                        !doc(card)?.querySelector(
                                            'ui-drawer'
                                        ) &&
                                        doc(card)?.querySelector(
                                            '[data-drawer-show]'
                                        )
                                ),
                            'original markup restored'
                        );
                        document
                            .querySelector(`[data-css-theme="${theme}"]`)
                            .click();
                        cards.forEach((card) => {
                            const button = card.querySelector(
                                '.toggle-dark-state-example'
                            );
                            if ((button.dataset.toggleDark === 'dark') !== dark)
                                button.click();
                            const rtl = card.querySelector('.toggle-rtl');
                            if (rtl.dataset.toggleDirection !== 'rtl')
                                rtl.click();
                        });
                        await delay(700);
                        const capture = (card, sdk) => {
                            const page = doc(card);
                            const panel = sdk
                                ? page.querySelector('ui-drawer-content')
                                : page.getElementById(
                                      page.querySelector('[data-drawer-show]')
                                          .dataset.drawerShow
                                  );
                            const style =
                                page.defaultView.getComputedStyle(panel);
                            return {
                                panel: box(panel),
                                height: frame(card).offsetHeight,
                                background: style.backgroundColor,
                                border: style.borderColor,
                                padding: style.padding,
                                font: style.fontFamily,
                            };
                        };
                        const original = cards.map((card) =>
                            capture(card, false)
                        );
                        const collapsed = cards.map((card) =>
                            card
                                .querySelector('[data-code-wrapper]')
                                .classList.contains('max-h-72')
                        );
                        cards.forEach((card) =>
                            card
                                .querySelector('[data-toggle-agentic-code]')
                                .click()
                        );
                        await until(
                            () =>
                                cards.every(
                                    (card) =>
                                        typeof frame(card).contentWindow
                                            .simulateAgent === 'function' &&
                                        doc(card)?.querySelector('ui-drawer')
                                ),
                            'mobile SDK ready'
                        );
                        cards.forEach((card, index) => {
                            const drawer = doc(card).querySelector('ui-drawer');
                            assert(
                                !drawer.api.isOpen(),
                                'Mobile agentic drawer starts closed: ' + index
                            );
                            drawer.api.setOpen(true);
                            if (drawer.hasAttribute('snap-points'))
                                drawer.api.setSnapPoint('content');
                        });
                        await delay(600);
                        cards.forEach((card, index) => {
                            const page = doc(card);
                            const current = capture(card, true);
                            assert(
                                current.height === original[index].height,
                                'Mobile height stable: ' + index
                            );
                            for (const property of [
                                'background',
                                'border',
                                'padding',
                                'font',
                            ])
                                assert(
                                    current[property] ===
                                        original[index][property],
                                    `${theme} ${dark} ${index} retains ${property}`
                                );
                            assert(
                                current.panel.width <= frame(card).clientWidth,
                                'Drawer fits mobile: ' + index
                            );
                            assert(
                                page.documentElement.dir === 'rtl' &&
                                    page.documentElement.dataset.theme ===
                                        theme,
                                'Theme and RTL applied'
                            );
                            assert(
                                page.defaultView.getComputedStyle(page.body)
                                    .paddingTop ===
                                    page.defaultView.getComputedStyle(page.body)
                                        .paddingBottom,
                                'Equal vertical padding'
                            );
                            assert(
                                card
                                    .querySelector('[data-code-wrapper]')
                                    .classList.contains('max-h-72') ===
                                    collapsed[index],
                                'Code stays collapsed'
                            );
                        });
                        const page = doc(cards[0]);
                        const highlighter = frame(
                            cards[0]
                        ).contentWindow.FlowbiteUISDK.createHighlighter();
                        highlighter.select(
                            page.querySelector('ui-drawer-content')
                        );
                        await delay(50);
                        for (const selector of [
                            '.docs-agent-highlight-cursor',
                            '.docs-agent-highlight-dimensions',
                        ]) {
                            const rect = box(page.querySelector(selector));
                            assert(
                                rect.x >= 0 &&
                                    rect.y >= 0 &&
                                    rect.x + rect.width <=
                                        frame(cards[0]).clientWidth + 1 &&
                                    rect.y + rect.height <=
                                        frame(cards[0]).clientHeight + 1,
                                'Selection label stays visible: ' +
                                    selector +
                                    JSON.stringify(rect)
                            );
                        }
                        assert(
                            page
                                .querySelector('.docs-agent-highlight')
                                .matches(':popover-open'),
                            'Annotation above the drawer'
                        );
                        highlighter.destroy();
                        return `All 13 drawers: mobile RTL, ${theme}, ${
                            dark ? 'dark' : 'light'
                        } styles and stable height passed.`;
                    },
                    theme,
                    dark
                )
            );
        }
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Drawer simulations passed.');
} finally {
    if (send) await send('Browser.close').catch(() => {});
    socket?.close();
    chrome.kill();
    if (chrome.exitCode === null && chrome.signalCode === null)
        await new Promise((done) => chrome.once('exit', done));
    await rm(profile, { recursive: true, force: true });
    await new Promise((done) => server.close(done));
}
