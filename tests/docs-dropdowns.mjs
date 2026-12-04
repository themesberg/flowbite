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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-dropdown-test-'));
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
        url: origin + '/docs/components/dropdowns/',
    });
    console.log(
        await evaluate(async () => {
            const delay = (ms) =>
                new Promise((resolve) => setTimeout(resolve, ms));
            const until = async (condition, name, timeout = 30000) => {
                const start = performance.now();
                while (!condition()) {
                    if (performance.now() - start > timeout)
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
                'docs load'
            );
            const cards = [...document.querySelectorAll('.code-example')];
            assert(cards.length === 27, '27 dropdown examples');
            const frame = (card) => card.querySelector('.iframe-code');
            const doc = (card) => frame(card).contentDocument;
            const rect = (el) => {
                const r = el.getBoundingClientRect();
                return [r.x, r.y, r.width, r.height].map(
                    (n) => Math.round(n * 10) / 10
                );
            };
            const measure = (page) =>
                [
                    ...page.querySelectorAll(
                        '[data-dropdown-toggle],flowbite-dropdown > button'
                    ),
                ].map((button) => ({ id: button.id, rect: rect(button) }));
            const checkSpace = (card, index, balanced = false) => {
                const page = doc(card);
                const navbar = page.querySelector('#exampleWrapper nav');
                if (navbar) {
                    assert(
                        Math.abs(navbar.getBoundingClientRect().top) <= 1,
                        'Navbar starts at the preview top: ' + index
                    );
                }
                const dropdowns = Object.values(
                    page.defaultView.FlowbiteInstances.getInstances('Dropdown')
                );
                const visible = (el) =>
                    el.getClientRects().length &&
                    el.getBoundingClientRect().height > 0;
                const panels = dropdowns
                    .map((dropdown) => dropdown._targetEl)
                    .filter(visible);
                const calendars = [
                    ...page.querySelectorAll('.datepicker'),
                ].filter(visible);
                for (const panel of [...panels, ...calendars]) {
                    const bounds = panel.getBoundingClientRect();
                    assert(
                        bounds.top >= 39 &&
                            bounds.bottom <= frame(card).clientHeight - 39,
                        `Menu clearance: ${index}, ${
                            panel.id || 'calendar'
                        }, top ${bounds.top}, bottom ${
                            frame(card).clientHeight - bounds.bottom
                        }`
                    );
                }
                if (
                    balanced &&
                    panels.length === 1 &&
                    dropdowns.length === 1 &&
                    !page.querySelector('nav, [date-rangepicker]')
                ) {
                    const trigger =
                        dropdowns[0]._triggerEl.getBoundingClientRect();
                    const panel = panels[0].getBoundingClientRect();
                    const top = Math.min(trigger.top, panel.top);
                    const bottom =
                        frame(card).clientHeight -
                        Math.max(trigger.bottom, panel.bottom);
                    assert(
                        Math.abs(top - bottom) <= 1,
                        `Balanced open preview: ${index}, top ${top}, bottom ${bottom}`
                    );
                }
            };
            cards.forEach((card, index) => checkSpace(card, index, true));
            const originals = cards.map((card) => ({
                height: frame(card).offsetHeight,
                buttons: measure(doc(card)),
                panels: [
                    ...doc(card).querySelectorAll('[data-dropdown-toggle]'),
                ].map((button) => {
                    const panel = doc(card).getElementById(
                        button.dataset.dropdownToggle
                    );
                    const style = doc(card).defaultView.getComputedStyle(panel);
                    return {
                        id: panel.id,
                        open: !panel.classList.contains('hidden'),
                        rect: rect(panel),
                        background: style.backgroundColor,
                        border: style.borderRadius,
                        padding: style.padding,
                    };
                }),
            }));
            for (const card of cards)
                card.querySelector('[data-toggle-agentic-code]').click();
            await until(
                () =>
                    cards.every(
                        (card) => frame(card).contentWindow.simulateAgent
                    ),
                'all UI SDK frames ready'
            );
            cards.forEach((card, index) => {
                const page = doc(card);
                assert(
                    [...page.querySelectorAll('flowbite-dropdown')].every(
                        (root) => !root.api.isOpen()
                    ),
                    'Agentic dropdowns start closed: ' + index
                );
                // Open explicitly to compare the component's styles and
                // geometry with the normal, initially open documentation.
                originals[index].panels
                    .filter((panel) => panel.open)
                    .forEach((panel) =>
                        page
                            .getElementById(panel.id)
                            .closest('flowbite-dropdown')
                            .api.setOpen(true)
                    );
            });
            await delay(700);
            const mismatches = [];
            cards.forEach((card, index) => {
                const page = doc(card);
                assert(
                    frame(card).offsetHeight === originals[index].height,
                    'Stable switch height: ' + index
                );
                const now = measure(page);
                if (
                    JSON.stringify(now) !==
                    JSON.stringify(originals[index].buttons)
                )
                    mismatches.push({
                        index,
                        before: originals[index].buttons,
                        after: now,
                    });
                originals[index].panels.forEach((original) => {
                    const panel = page.getElementById(original.id),
                        style = page.defaultView.getComputedStyle(panel);
                    assert(
                        style.backgroundColor === original.background &&
                            style.borderRadius === original.border &&
                            style.padding === original.padding,
                        'Original panel style: ' + index
                    );
                    assert(
                        panel.classList.contains('hidden') === !original.open,
                        'Initial dropdown state: ' + index
                    );
                    if (
                        original.open &&
                        JSON.stringify(rect(panel)) !==
                            JSON.stringify(original.rect)
                    )
                        mismatches.push({
                            index,
                            panel: original.id,
                            before: original.rect,
                            after: rect(panel),
                        });
                });
            });
            assert(
                !mismatches.length,
                'Geometry changed: ' + JSON.stringify(mismatches)
            );
            cards.forEach((card) =>
                doc(card)
                    .querySelectorAll('flowbite-dropdown')
                    .forEach((root) => root.api.setOpen(false))
            );
            window.dropdownChecks = {
                cards,
                frame,
                doc,
                delay,
                until,
                assert,
                originals,
                checkSpace,
            };
            return 'All 27 dropdowns start closed in agentic previews and retain their open geometry, styles, and preview height.';
        })
    );

    console.log(
        await evaluate(async () => {
            const {
                cards,
                frame,
                doc,
                delay,
                until,
                assert,
                originals,
                checkSpace,
            } = window.dropdownChecks;
            const events = cards.map(() => []);
            const saved = cards.map((card) =>
                [...doc(card).querySelectorAll('flowbite-dropdown')].map(
                    (root) => ({
                        open: root.api.isOpen(),
                        value: root.api.getValue(),
                    })
                )
            );
            cards.forEach((card, index) =>
                doc(card)
                    .querySelectorAll('flowbite-dropdown,flowbite-datepicker')
                    .forEach((root) => {
                        ['openchange', 'valuechange', 'action'].forEach(
                            (type) =>
                                root.addEventListener(type, (e) =>
                                    events[index].push({
                                        type,
                                        component: e.target.localName,
                                        label: e.target.getAttribute(
                                            'aria-label'
                                        ),
                                        source: e.detail.source,
                                        value: e.detail.value,
                                    })
                                )
                        );
                    })
            );
            const heights = cards.map(() => new Set());
            let sampling = true;
            const sample = () => {
                cards.forEach((card, index) => {
                    heights[index].add(frame(card).offsetHeight);
                    checkSpace(card, index);
                });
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
                'all dropdown sequences finish',
                40000
            );
            sampling = false;
            cards.forEach((card, index) => {
                const page = doc(card);
                const actual = [
                    ...page.querySelectorAll('flowbite-dropdown'),
                ].map((root) => ({
                    open: root.api.isOpen(),
                    value: root.api.getValue(),
                }));
                assert(
                    JSON.stringify(actual) === JSON.stringify(saved[index]),
                    'Restored dropdown state: ' +
                        index +
                        ' ' +
                        JSON.stringify(actual)
                );
                assert(
                    events[index].filter((event) => event.source === 'agent')
                        .length >= 2,
                    'Real SDK actions: ' +
                        index +
                        ' ' +
                        JSON.stringify(events[index])
                );
                page.querySelectorAll('flowbite-dropdown').forEach((root) => {
                    const first = events[index].find(
                        (event) =>
                            event.source === 'agent' &&
                            event.component === 'flowbite-dropdown' &&
                            event.type === 'openchange' &&
                            event.label === root.getAttribute('aria-label')
                    );
                    assert(
                        first?.value === true,
                        'First dropdown action opens it: ' + index
                    );
                });
                assert(
                    heights[index].size === 1 &&
                        heights[index].has(originals[index].height),
                    'Stable animation height: ' +
                        index +
                        ' ' +
                        JSON.stringify([...heights[index]])
                );
                assert(
                    !page.querySelector('.docs-agent-highlight'),
                    'Removed overlay: ' + index
                );
            });
            for (const index of [6, 7, 8, 9, 10, 11, 12, 14, 15, 21])
                assert(
                    events[index].some(
                        (event) =>
                            event.type === 'valuechange' &&
                            event.source === 'agent'
                    ),
                    'Actual value selection: ' + index
                );
            const calendar = doc(cards[21]).querySelector(
                'flowbite-datepicker'
            );
            assert(
                JSON.stringify(calendar.api.getValue()) === '[null,null]',
                'Date range restored'
            );
            return 'All 27 simulations perform real SDK actions, preserve height, and restore selections, dates, and menus.';
        })
    );

    console.log(
        await evaluate(async () => {
            const { cards, doc, until, delay, assert } = window.dropdownChecks;
            const card = cards[15],
                page = doc(card),
                root = page.querySelector('flowbite-dropdown');
            root.api.setOpen(true);
            root.api.setText('search', 'Robert');
            root.api.setChecked('dropdown-user-10', true);
            const saved = root.api.getValue();
            card.querySelector('.toggle-agents').click();
            await until(
                () => page.querySelector('.docs-agent-highlight'),
                'selection overlay'
            );
            await delay(200);
            root.firstElementChild.dispatchEvent(
                new page.defaultView.KeyboardEvent('keydown', {
                    key: 'Escape',
                    bubbles: true,
                })
            );
            assert(
                !root.api.isOpen(),
                'Escape closes dropdown after taking over'
            );
            await delay(800);
            assert(!root.api.isOpen(), 'No late simulation restoration');
            assert(
                JSON.stringify(root.api.getValue()) === JSON.stringify(saved),
                'Cancel preserves search and selected users'
            );
            assert(
                card
                    .querySelector('.toggle-agents')
                    .getAttribute('aria-pressed') === 'false',
                'Preview stopped'
            );
            return 'Stopping a preview restores existing selections; Escape takes over without a late reset.';
        })
    );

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
                        const {
                            cards,
                            frame,
                            doc,
                            until,
                            delay,
                            assert,
                            checkSpace,
                        } = window.dropdownChecks;
                        for (const card of cards) {
                            frame(card).style.width = '390px';
                            frame(card).style.maxWidth = '100%';
                            const page = doc(card);
                            page.documentElement.dataset.theme = theme;
                            page.documentElement.classList.toggle('dark', dark);
                            page.documentElement.dir = 'rtl';
                            const sheet = page.getElementById('theme');
                            sheet.href = sheet.href.replace(
                                /(?:main|minimal|enterprise|playful|mono)\.css/,
                                `${theme === 'modern' ? 'main' : theme}.css`
                            );
                        }
                        await until(
                            () =>
                                cards.every((card) =>
                                    [
                                        ...doc(card).querySelectorAll(
                                            'link[rel=stylesheet]'
                                        ),
                                    ].every((link) => link.sheet)
                                ),
                            'theme styles'
                        );
                        await delay(300);
                        // Theme changes in this harness bypass the toolbar.
                        cards.forEach((card) =>
                            frame(card).dispatchEvent(new Event('docs:resize'))
                        );
                        for (const [index, card] of cards.entries()) {
                            const page = doc(card),
                                root = page.querySelector('flowbite-dropdown');
                            const nav = page.querySelector(
                                '[data-dropdown-navigation-toggle]'
                            );
                            if (
                                nav &&
                                nav.getClientRects().length &&
                                nav.getAttribute('aria-expanded') === 'false'
                            )
                                nav.click();
                            root.api.setOpen(true);
                            await delay(20);
                            checkSpace(card, index, true);
                            const before = frame(card).offsetHeight;
                            const panel = root.querySelector(
                                'flowbite-dropdown-content'
                            ).firstElementChild;
                            const bounds = panel.getBoundingClientRect();
                            const styles = page.defaultView.getComputedStyle(
                                page.body
                            );
                            assert(
                                page.querySelector('#exampleWrapper nav')
                                    ? styles.paddingTop === '0px' &&
                                          styles.paddingBottom === '40px'
                                    : styles.paddingTop ===
                                          styles.paddingBottom,
                                'Navbar top alignment or balanced standalone padding: ' +
                                    index
                            );
                            assert(
                                bounds.width <= frame(card).clientWidth + 1,
                                'Panel fits mobile width: ' +
                                    index +
                                    ' ' +
                                    bounds.width
                            );
                            const highlighter =
                                frame(
                                    card
                                ).contentWindow.FlowbiteUISDK.createHighlighter();
                            highlighter.select(panel, {
                                cursorPlacement: 'top-left',
                            });
                            assert(
                                frame(card).offsetHeight === before,
                                'Highlight does not resize: ' + index
                            );
                            highlighter.destroy();
                        }
                        return `All dropdowns: ${theme}, ${
                            dark ? 'dark' : 'light'
                        }, mobile RTL styles and stable height passed.`;
                    },
                    theme,
                    dark
                )
            );
        }
    }
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Dropdown browser checks passed.');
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
