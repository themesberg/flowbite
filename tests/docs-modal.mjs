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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-modal-test-'));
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
    await call('Page.navigate', { url: origin + '/docs/components/modal/' });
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
            'modal docs'
        );
        const cards = [...document.querySelectorAll('.code-example')];
        assert(cards.length === 11, 'Eleven examples');
        const frame = (card) => card.querySelector('.iframe-code'),
            page = (card) => frame(card).contentDocument;
        const modals = (card) =>
            Object.values(
                page(card).defaultView.FlowbiteInstances?.getInstances(
                    'Modal'
                ) || {}
            );
        const root = (modal) => modal._targetEl.closest('flowbite-modal');
        const show = (modal) =>
            root(modal) ? root(modal).api.setOpen(true) : modal.show();
        const hide = (modal) =>
            root(modal) ? root(modal).api.setOpen(false) : modal.hide();
        const rect = (el) => {
            const r = el.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(
                (n) => Math.round(n * 10) / 10
            );
        };
        const appearance = (modal) =>
            [
                modal._targetEl,
                ...modal._targetEl.querySelectorAll(
                    'div,h3,p,label,input,select,textarea,button,a,ul,li,ol,span,svg'
                ),
            ]
                .filter((el) => !el.matches('input[type="radio"]'))
                .map((el) => {
                    const style =
                        el.ownerDocument.defaultView.getComputedStyle(el);
                    return {
                        tag: el.localName,
                        rect: rect(el),
                        color: style.color,
                        background: style.backgroundColor,
                        border: style.borderColor,
                        radius: style.borderRadius,
                        padding: style.padding,
                        font: style.font,
                    };
                });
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
                            modals(card).length
                    ),
                'runtime ready'
            );
            await delay(100);
        };
        const measure = async () => {
            const records = [];
            for (const card of cards) {
                const list = modals(card);
                list.forEach(hide);
                const buttons = [
                    ...page(card).querySelectorAll(
                        '[data-modal-toggle], flowbite-modal > button'
                    ),
                ].map(rect);
                const panels = [];
                for (const modal of list) {
                    show(modal);
                    await delay(20);
                    panels.push({
                        id: modal._targetEl.id,
                        elements: appearance(modal),
                    });
                    hide(modal);
                }
                records.push({
                    height: frame(card).clientHeight,
                    buttons,
                    panels,
                });
            }
            return records;
        };
        await until(
            () =>
                cards.every(
                    (card) =>
                        modals(card).length && frame(card).clientHeight > 100
                ),
            'native frames'
        );
        window.modalChecks = {
            cards,
            frame,
            page,
            modals,
            root,
            show,
            hide,
            rect,
            appearance,
            switchMode,
            measure,
            until,
            delay,
            assert,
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
                        modals,
                        root,
                        show,
                        hide,
                        rect,
                        switchMode,
                        measure,
                        until,
                        delay,
                        assert,
                    } = window.modalChecks;
                    cards.forEach((card) =>
                        card.dispatchEvent(
                            new CustomEvent('docs:appearance', {
                                detail: { direction, dark },
                            })
                        )
                    );
                    await switchMode(false);
                    const native = await measure();
                    await switchMode(true);
                    cards.forEach((card, i) => {
                        assert(
                            modals(card).every((modal) => !modal.isVisible()),
                            'Starts closed: ' + i
                        );
                        assert(
                            frame(card).clientHeight === native[i].height,
                            'Stable switch height: ' + i
                        );
                        assert(
                            !card.classList.contains('code-expanded'),
                            'Code stays collapsed'
                        );
                    });
                    const sdk = await measure();
                    sdk.forEach((record, i) => {
                        assert(
                            record.height === native[i].height,
                            'Native height: ' + i
                        );
                        assert(
                            JSON.stringify(record.buttons) ===
                                JSON.stringify(native[i].buttons),
                            `Trigger spacing ${i}: ${JSON.stringify({
                                sdk: record.buttons,
                                native: native[i].buttons,
                            })}`
                        );
                        record.panels.forEach((panel, j) => {
                            const expected = native[i].panels[j];
                            const diffs = panel.elements.flatMap((element, k) =>
                                JSON.stringify(element) ===
                                JSON.stringify(expected.elements[k])
                                    ? []
                                    : [
                                          {
                                              k,
                                              sdk: element,
                                              native: expected.elements[k],
                                          },
                                      ]
                            );
                            assert(
                                !diffs.length,
                                `Modal styles ${i}/${j} ${innerWidth}px: ${JSON.stringify(
                                    diffs.slice(0, 4)
                                )}`
                            );
                            assert(
                                panel.elements.length ===
                                    expected.elements.length,
                                'All native elements preserved'
                            );
                        });
                        assert(
                            page(cards[i]).documentElement.scrollWidth <=
                                frame(cards[i]).clientWidth,
                            'No horizontal overflow: ' + i
                        );
                    });
                    const heights = cards.map(
                            (card) => frame(card).clientHeight
                        ),
                        events = cards.map(() => []),
                        changes = [];
                    let highlights = 0,
                        forms = 0,
                        submitted = 0;
                    cards.forEach((card, i) => {
                        const doc = page(card),
                            timeout = doc.defaultView.setTimeout.bind(
                                doc.defaultView
                            );
                        doc.defaultView.setTimeout = (fn, ms, ...args) =>
                            timeout(fn, Math.min(ms || 0, 90), ...args);
                        doc.addEventListener('submit', () => submitted++);
                        doc.querySelectorAll('flowbite-modal').forEach((root) =>
                            root.addEventListener('openchange', (event) => {
                                if (event.detail.source === 'agent')
                                    events[i].push([
                                        root.getAttribute('aria-label'),
                                        event.detail.value,
                                    ]);
                            })
                        );
                        doc.querySelectorAll('flowbite-form').forEach((form) =>
                            form.addEventListener('valuechange', (event) => {
                                if (event.detail.source === 'agent') forms++;
                            })
                        );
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
                        'simulations finish'
                    );
                    clearInterval(monitor);
                    assert(
                        !changes.length,
                        'No simulation height shifts: ' + changes
                    );
                    assert(highlights >= 11, 'Visible agent overlays');
                    assert(forms >= 8, 'Agent edits form fields and choices');
                    assert(submitted === 0, 'No form submissions');
                    cards.forEach((card, i) => {
                        const opens = events[i].filter(
                            ([, open]) => open
                        ).length;
                        assert(
                            opens === modals(card).length &&
                                events[i][0]?.[1] === true,
                            'Every modal opens first: ' +
                                i +
                                ' ' +
                                JSON.stringify(events[i])
                        );
                        assert(
                            modals(card).every((modal) => !modal.isVisible()),
                            'Closed state restored: ' + i
                        );
                        assert(
                            !page(card).querySelector('.docs-agent-highlight'),
                            'Overlay cleaned up'
                        );
                        assert(
                            !page(card).body.classList.contains(
                                'overflow-hidden'
                            ),
                            'Scroll lock removed'
                        );
                    });
                    return `All 11 examples and 17 dialogs preserve native styles, sizes, placements, trigger spacing, and stable preview heights at ${innerWidth}px ${direction} ${
                        dark ? 'dark' : 'light'
                    }.`;
                },
                direction,
                dark
            )
        );
    }
    console.log(
        await evaluate(async () => {
            const {
                cards,
                page,
                modals,
                root,
                show,
                hide,
                switchMode,
                until,
                delay,
                assert,
            } = window.modalChecks;
            await switchMode(false);
            const progress = modals(cards[7])[0];
            for (const control of progress._targetEl.querySelectorAll('[data-modal-hide]')) {
                show(progress);
                control.click();
                assert(!progress.isVisible(), 'Progress modal control closes its own dialog');
            }
            await switchMode(true);
            const card = cards[0],
                modal = modals(card)[0],
                host = root(modal),
                doc = page(card);
            show(modal);
            await delay(50);
            const trigger = host.firstElementChild,
                panel = modal._targetEl;
            const closes = [...panel.querySelectorAll('button')];
            closes.at(-1).focus();
            closes
                .at(-1)
                .dispatchEvent(
                    new doc.defaultView.KeyboardEvent('keydown', {
                        key: 'Tab',
                        bubbles: true,
                        cancelable: true,
                    })
                );
            assert(doc.activeElement === closes[0], 'Tab wraps inside modal');
            panel.click();
            assert(!modal.isVisible(), 'Dynamic backdrop closes');
            show(modal);
            const overlay = doc.defaultView.FlowbiteUISDK.createHighlighter();
            overlay.select(panel.firstElementChild, {
                cursorPlacement: 'top-left',
            });
            await delay(50);
            const highlight = doc.querySelector('.docs-agent-highlight');
            assert(
                highlight.matches(':popover-open'),
                'Highlighter uses top layer above modal'
            );
            const name = doc
                .querySelector('.docs-agent-highlight-name')
                .getBoundingClientRect();
            assert(
                name.top >= 0 &&
                    name.bottom <= doc.documentElement.clientHeight,
                'Agent name is visible'
            );
            overlay.destroy();
            hide(modal);
            const staticModal = modals(cards[1])[0];
            show(staticModal);
            staticModal._targetEl.click();
            assert(staticModal.isVisible(), 'Static backdrop stays open');
            staticModal._targetEl.dispatchEvent(
                new (page(cards[1]).defaultView.KeyboardEvent)('keydown', {
                    key: 'Escape',
                    bubbles: true,
                    cancelable: true,
                })
            );
            assert(!staticModal.isVisible(), 'Escape closes static modal');
            return 'Keyboard focus, backdrop rules, and overlay visibility passed.';
        })
    );
    assert.deepEqual(errors, [], 'No browser exceptions');
    console.log('Modal browser checks passed.');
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
