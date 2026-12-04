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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-speed-dial-test-'));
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
        url: origin + '/docs/components/speed-dial/',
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
        assert(cards.length === 14, 'Fourteen speed dial examples');
        const frame = (card) => card.querySelector('.iframe-code');
        const page = (card) => frame(card).contentDocument;
        const dials = (card) =>
            Object.values(
                frame(card).contentWindow.FlowbiteInstances?.getInstances(
                    'Dial'
                ) || {}
            );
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
            await delay(120);
        };
        const open = async (active) => {
            for (const card of cards) {
                const win = page(card).defaultView;
                win.document.activeElement?.blur();
                const hosts = [
                    ...page(card).querySelectorAll('flowbite-speed-dial'),
                ];
                if (hosts.length)
                    hosts.forEach((host) => host.api.restore({ open: active }));
                else
                    dials(card).forEach((dial) =>
                        active ? dial.show() : dial.hide()
                    );
            }
            await delay(60);
        };
        const appearance = (card) => {
            const doc = page(card);
            return [
                ...doc.querySelectorAll(
                    '#exampleWrapper div, #exampleWrapper button, #exampleWrapper a, #exampleWrapper span, #exampleWrapper svg, #exampleWrapper path, #exampleWrapper ul, #exampleWrapper li'
                ),
            ]
                .filter(
                    (el) =>
                        !el.closest('[role="tooltip"]') &&
                        el.getClientRects().length &&
                        doc.defaultView.getComputedStyle(el).position !==
                            'absolute'
                )
                .map((el) => {
                    const rect = el.getBoundingClientRect();
                    const style = doc.defaultView.getComputedStyle(el);
                    return {
                        tag: el.localName,
                        rect: [rect.x, rect.y, rect.width, rect.height],
                        styles: [
                            'color',
                            'backgroundColor',
                            'borderRadius',
                            'borderWidth',
                            'borderColor',
                            'padding',
                            'margin',
                            'font',
                        ].map((key) => style[key]),
                    };
                });
        };
        const compare = (current, before, name) => {
            assert(
                current.length === before.length,
                'Element count ' +
                    name +
                    ': ' +
                    current.length +
                    ' / ' +
                    before.length
            );
            current.forEach((item, index) => {
                assert(item.tag === before[index].tag, 'Same element ' + name);
                assert(
                    JSON.stringify(item.styles) ===
                        JSON.stringify(before[index].styles),
                    `Same styles ${name} / ${index}: ${JSON.stringify(
                        item.styles
                    )} vs ${JSON.stringify(before[index].styles)}`
                );
                item.rect.forEach((value, axis) =>
                    assert(
                        Math.abs(value - before[index].rect[axis]) <= 1,
                        `Same geometry ${name} / ${index} / ${axis}: ${item.rect} vs ${before[index].rect}`
                    )
                );
            });
        };
        const checkSpace = (card, index) => {
            assert(
                page(card).documentElement.scrollWidth <=
                    frame(card).clientWidth,
                'No horizontal overflow ' + index
            );
            for (const dial of dials(card)) {
                const rect = dial._parentEl.getBoundingClientRect();
                assert(
                    rect.top >= 39 &&
                        rect.bottom <= frame(card).clientHeight - 39,
                    `Menu has balanced reserved space ${index}: ${rect.top}, ${
                        rect.bottom
                    }, ${frame(card).clientHeight}`
                );
                assert(
                    rect.left >= -1 &&
                        rect.right <= frame(card).clientWidth + 1,
                    'Dial in frame ' + index
                );
                if (dial.isVisible()) {
                    const panel = dial._targetEl.getBoundingClientRect();
                    assert(
                        panel.top >= 39 &&
                            panel.bottom <= frame(card).clientHeight - 39,
                        'Open menu fits reserved space ' + index
                    );
                }
            }
        };
        window.dialChecks = {
            delay,
            assert,
            until,
            cards,
            frame,
            page,
            dials,
            switchMode,
            open,
            appearance,
            compare,
            checkSpace,
        };
    });
    for (const [width, direction, dark, theme] of process.argv.includes(
        '--keyboard-only'
    )
        ? []
        : [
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
                async (direction, dark, theme, positionOnly) => {
                    const {
                        delay,
                        assert,
                        until,
                        cards,
                        frame,
                        page,
                        dials,
                        switchMode,
                        open,
                        appearance,
                        compare,
                        checkSpace,
                    } = window.dialChecks;
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark, theme },
                            })
                        )
                    );
                    await switchMode(false);
                    await open(false);
                    const baseline = cards.map((card) => ({
                        height: frame(card).offsetHeight,
                        closed: appearance(card),
                        triggers: dials(card).map((dial) =>
                            dial._triggerEl.getBoundingClientRect().toJSON()
                        ),
                    }));
                    const checkTriggers = (card, index) => {
                        const padding = parseFloat(
                            page(card).defaultView.getComputedStyle(
                                page(card).body
                            ).paddingTop
                        );
                        dials(card).forEach((dial, child) => {
                            const before = baseline[index].triggers[child];
                            const trigger =
                                dial._triggerEl.getBoundingClientRect();
                            const panel =
                                dial._targetEl.getBoundingClientRect();
                            const atTop = index === 6 || index === 9;
                            // The horizontal row can shrink on mobile, but its
                            // end edge must remain fixed when the menu opens.
                            const axis =
                                index === 11
                                    ? direction === 'rtl'
                                        ? 'left'
                                        : 'right'
                                    : 'x';
                            assert(
                                Math.abs(trigger[axis] - before[axis]) <= 1 &&
                                    Math.abs(trigger.y - before.y) <= 1,
                                `Trigger stays anchored ${index}:${child}: ${before.x},${before.y} -> ${trigger.x},${trigger.y}`
                            );
                            assert(
                                Math.abs(
                                    (atTop
                                        ? trigger.top
                                        : frame(card).clientHeight -
                                          trigger.bottom) - padding
                                ) <= 1,
                                'Trigger keeps its original corner ' + index
                            );
                            assert(
                                index === 11
                                    ? direction === 'rtl'
                                        ? panel.left >= trigger.right
                                        : panel.right <= trigger.left
                                    : atTop
                                    ? panel.top >= trigger.bottom
                                    : panel.bottom <= trigger.top,
                                'Menu opens in its original direction ' + index
                            );
                        });
                    };
                    await open(true);
                    const expanded = cards.map(appearance);
                    cards.forEach(checkSpace);
                    cards.forEach(checkTriggers);
                    await open(false);
                    await switchMode(true);
                    cards.forEach((card, index) => {
                        assert(
                            frame(card).offsetHeight === baseline[index].height,
                            'Runtime height ' + index
                        );
                        compare(
                            appearance(card),
                            baseline[index].closed,
                            'closed ' + index
                        );
                    });
                    await open(true);
                    cards.forEach((card, index) => {
                        compare(
                            appearance(card),
                            expanded[index],
                            'open ' + index
                        );
                        checkSpace(card, index);
                        checkTriggers(card, index);
                    });
                    await open(false);
                    if (positionOnly)
                        return {
                            width: innerWidth,
                            direction,
                            theme,
                            anchoredDials: 18,
                            runtimes: 2,
                        };
                    const firstEvents = [];
                    const actions = [];
                    const selected = new Set();
                    const failures = [];
                    cards.forEach((card, index) => {
                        const win = page(card).defaultView;
                        const timeout = win.setTimeout.bind(win);
                        win.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 60), ...args);
                        page(card)
                            .querySelectorAll('flowbite-speed-dial')
                            .forEach((host, child) => {
                                const key = index + ':' + child;
                                let first = true;
                                host.addEventListener('openchange', (event) => {
                                    if (first) {
                                        firstEvents.push([
                                            key,
                                            event.detail.value,
                                        ]);
                                        first = false;
                                    }
                                });
                                host.addEventListener('action', (event) =>
                                    actions.push([key, event.detail.source])
                                );
                            });
                    });
                    const monitor = setInterval(
                        () =>
                            cards.forEach((card, index) => {
                                if (
                                    frame(card).offsetHeight !==
                                    baseline[index].height
                                )
                                    failures.push(
                                        'Simulation height changed ' + index
                                    );
                                const doc = page(card);
                                const overlay = doc.querySelector(
                                    '.docs-agent-highlight:not([hidden])'
                                );
                                if (overlay) {
                                    selected.add(index);
                                    for (const element of [
                                        overlay,
                                        ...overlay.querySelectorAll(
                                            '.docs-agent-highlight-cursor,.docs-agent-highlight-dimensions'
                                        ),
                                    ]) {
                                        const rect =
                                            element.getBoundingClientRect();
                                        if (
                                            rect.left < -1 ||
                                            rect.top < -1 ||
                                            rect.right >
                                                frame(card).clientWidth + 1 ||
                                            rect.bottom >
                                                frame(card).clientHeight + 1
                                        )
                                            failures.push(
                                                'Annotation outside frame ' +
                                                    index +
                                                    ' ' +
                                                    element.className
                                            );
                                    }
                                }
                                for (const tip of doc.querySelectorAll(
                                    '[role="tooltip"].visible'
                                )) {
                                    const rect = tip.getBoundingClientRect();
                                    if (
                                        rect.left < -1 ||
                                        rect.top < -1 ||
                                        rect.right >
                                            frame(card).clientWidth + 1 ||
                                        rect.bottom >
                                            frame(card).clientHeight + 1
                                    )
                                        failures.push(
                                            'Tooltip outside frame ' + index
                                        );
                                }
                            }),
                        16
                    );
                    try {
                        // Native actions move focus. Run one preview at a time,
                        // as a person does, so another iframe cannot blur its menu.
                        for (const card of cards) {
                            await frame(card).contentWindow.simulateAgent(
                                new (frame(
                                    card
                                ).contentWindow.AbortController)().signal
                            );
                        }
                    } finally {
                        clearInterval(monitor);
                    }
                    assert(!failures.length, failures[0]);
                    assert(
                        selected.size === 14,
                        'All examples highlight actions'
                    );
                    assert(
                        firstEvents.length === 18 &&
                            firstEvents.every(([, value]) => value === true),
                        'Every dial opens first ' + JSON.stringify(firstEvents)
                    );
                    assert(
                        actions.length === 54 &&
                            actions.every(([, source]) => source === 'agent'),
                        'Three real agent actions per dial'
                    );
                    cards.forEach((card, index) => {
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Selection cleaned ' + index
                        );
                        assert(
                            [
                                ...page(card).querySelectorAll(
                                    'flowbite-speed-dial'
                                ),
                            ].every(
                                (host) =>
                                    !host.api.isOpen() &&
                                    !host.api.getState().tooltip
                            ),
                            'State restored ' + index
                        );
                        compare(
                            appearance(card),
                            baseline[index].closed,
                            'restored ' + index
                        );
                    });
                    // Exercise the toolbar path from vanilla, then stop during the open menu.
                    await switchMode(false);
                    const card = cards[0];
                    card.querySelector('.toggle-agents').click();
                    await until(
                        () =>
                            page(card)
                                .querySelector('flowbite-speed-dial')
                                ?.api?.isOpen(),
                        'toolbar opening'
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
                        !page(card)
                            .querySelector('flowbite-speed-dial')
                            .api.isOpen(),
                        'Stop restores closed menu'
                    );
                    assert(
                        frame(card).offsetHeight === baseline[0].height,
                        'Stop keeps height'
                    );
                    return {
                        width: innerWidth,
                        direction,
                        dark,
                        theme,
                        examples: 14,
                        dials: 18,
                    };
                },
                direction,
                dark,
                theme,
                process.argv.includes('--position-only')
            )
        );
    }
    // Real pointer input must keep the trigger under the pointer after opening.
    for (const sdk of [false, true]) {
        await call('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: 0,
            y: 0,
        });
        const pointer = await evaluate(async (sdk) => {
            const { cards, frame, dials, switchMode, open } = window.dialChecks;
            const card = cards[0];
            await switchMode(sdk, [card]);
            await open(false);
            frame(card).scrollIntoView({ block: 'center' });
            const parent = frame(card).getBoundingClientRect();
            const trigger = dials(card)[0]._triggerEl.getBoundingClientRect();
            return {
                x: parent.x + trigger.x + trigger.width / 2,
                y: parent.y + trigger.y + trigger.height / 2,
                trigger: trigger.toJSON(),
                height: frame(card).offsetHeight,
            };
        }, sdk);
        await call('Input.dispatchMouseEvent', {
            type: 'mouseMoved',
            x: pointer.x,
            y: pointer.y,
        });
        await evaluate(async (before) => {
            const { cards, frame, dials, delay, assert } = window.dialChecks;
            await delay(350);
            const card = cards[0];
            const dial = dials(card)[0];
            const trigger = dial._triggerEl.getBoundingClientRect();
            const panel = dial._targetEl.getBoundingClientRect();
            assert(dial.isVisible(), 'Hover keeps the default menu open');
            assert(
                Math.abs(trigger.y - before.trigger.y) <= 1 &&
                    Math.abs(trigger.x - before.trigger.x) <= 1,
                'Default trigger stays under the pointer'
            );
            assert(
                panel.bottom <= trigger.top,
                'Default menu expands upward on hover'
            );
            assert(
                frame(card).offsetHeight === before.height,
                'Hover keeps the preview height'
            );
        }, pointer);
    }
    console.log('Default hover stays anchored in vanilla and UI SDK previews.');
    await evaluate(async () => {
        const { cards, page, switchMode, assert } = window.dialChecks;
        await switchMode(true, [cards[11], cards[13]]);
        const doc = page(cards[11]);
        const host = doc.querySelector('flowbite-speed-dial');
        const trigger = host.querySelector('[data-speed-dial-toggle]');
        const actions = [...host.querySelectorAll('[data-speed-dial-action]')];
        trigger.focus({ preventScroll: true });
        const key =
            doc.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
        trigger.dispatchEvent(
            new doc.defaultView.KeyboardEvent('keydown', { key, bubbles: true })
        );
        assert(
            doc.activeElement === actions[0],
            'Horizontal keyboard navigation enters the first action'
        );
        actions[0].dispatchEvent(
            new doc.defaultView.KeyboardEvent('keydown', { key, bubbles: true })
        );
        assert(
            doc.activeElement === actions[1],
            'Horizontal keyboard navigation respects RTL'
        );
        actions[1].dispatchEvent(
            new doc.defaultView.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert(
            !host.api.isOpen() && doc.activeElement === trigger,
            'Escape closes and returns focus'
        );
        const clickDoc = page(cards[13]);
        clickDoc
            .querySelector('[data-speed-dial-toggle]')
            .focus({ preventScroll: true });
        assert(
            !clickDoc.querySelector('flowbite-speed-dial').api.isOpen(),
            'Click trigger stays closed on focus'
        );
    });
    await call('Input.dispatchKeyEvent', {
        type: 'keyDown',
        text: '\r',
        unmodifiedText: '\r',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
    });
    await call('Input.dispatchKeyEvent', {
        type: 'keyUp',
        key: 'Enter',
        code: 'Enter',
        windowsVirtualKeyCode: 13,
    });
    await evaluate(() => {
        const { cards, page, assert } = window.dialChecks;
        assert(
            page(cards[13]).querySelector('flowbite-speed-dial').api.isOpen(),
            'Enter opens the click-triggered menu'
        );
    });
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Speed dial browser checks passed.');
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
