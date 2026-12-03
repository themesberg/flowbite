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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-alerts-test-'));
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
    await call('Page.navigate', { url: origin + '/docs/components/alerts/' });
    console.log(
        await evaluate(async (mutateLayout) => {
            const passed = [];
            const assert = (condition, message) => {
                if (!condition) throw new Error(message);
                passed.push(message);
            };
            const delay = (ms) => new Promise((done) => setTimeout(done, ms));
            const until = async (check, message, timeout = 15000) => {
                const start = performance.now();
                while (!check()) {
                    if (performance.now() - start > timeout)
                        throw new Error('Timed out: ' + message);
                    await delay(25);
                }
            };
            await until(
                () =>
                    document.readyState === 'complete' &&
                    document
                        .querySelector('[data-toggle-html-code]')
                        .classList.contains('!bg-neutral-tertiary'),
                'docs ready'
            );
            const cards = [...document.querySelectorAll('.code-example')];
            const frame = (card) => card.querySelector('iframe');
            const doc = (card) => frame(card).contentDocument;
            const roots = (card) => [
                ...doc(card).querySelectorAll(
                    'flowbite-alert, flowbite-dismissible-alert'
                ),
            ];
            window.checks = {
                passed,
                assert,
                delay,
                until,
                cards,
                frame,
                doc,
                roots,
            };
            assert(cards.length === 8, 'All eight alert examples');
            const expected = [5, 5, 5, 4, 5, 5, 5, 5];
            await until(
                () =>
                    cards.every(
                        (card) =>
                            doc(card)?.readyState === 'complete' &&
                            doc(card).querySelector('[role="alert"]')
                    ),
                'vanilla frames loaded'
            );
            const heightSamples = cards.map(() => []);
            const sampleHeights = () => {
                cards.forEach((card, i) =>
                    heightSamples[i].push(
                        frame(card).getBoundingClientRect().height
                    )
                );
                window.checks.heightFrame =
                    requestAnimationFrame(sampleHeights);
            };
            window.checks.heightSamples = heightSamples;
            sampleHeights();
            window.checks.vanilla = cards.map((card) =>
                [...doc(card).querySelectorAll('[role="alert"]')].map((el) => ({
                    text: el.textContent.replace(/\s+/g, ' ').trim(),
                    width: el.getBoundingClientRect().width,
                    height: el.getBoundingClientRect().height,
                }))
            );
            for (const [i, card] of cards.entries()) {
                assert(
                    card.querySelectorAll('[role="tab"]').length === 3,
                    `Example ${i}: three tabs`
                );
                assert(
                    !frame(card).contentWindow.FlowbiteUISDK,
                    `Example ${i}: vanilla runtime initially`
                );
                assert(
                    doc(card).querySelectorAll('[role="alert"]').length ===
                        expected[i],
                    `Example ${i}: original alerts present`
                );
                card.querySelector('[data-toggle-agentic-code]').click();
                assert(
                    card
                        .querySelector('[data-code-wrapper]')
                        .classList.contains('max-h-72'),
                    `Example ${i}: SDK tab stays collapsed`
                );
            }
            await until(
                () =>
                    cards.every(
                        (card) =>
                            typeof frame(card).contentWindow.simulateAgent ===
                            'function'
                    ),
                'SDK loaded'
            );
            if (mutateLayout)
                roots(cards[0]).forEach(
                    (root) => (root.style.display = 'inline')
                );
            window.checks.agents = cards.map((card) =>
                frame(card).contentWindow.FlowbiteUISDK.createAgent()
            );
            for (const [i, card] of cards.entries()) {
                const entries = await window.checks.agents[i].snapshot();
                assert(
                    entries.length === expected[i],
                    `Example ${i}: every alert is discoverable`
                );
                for (const [j, entry] of entries.entries()) {
                    const alert = roots(card)[j];
                    assert(
                        entry.label === alert.getAttribute('aria-label') &&
                            !!entry.label,
                        `Example ${i}.${j}: named alert`
                    );
                    assert(
                        entry.text?.join(' ').length > 20,
                        `Example ${i}.${j}: message exposed`
                    );
                    assert(
                        entry.actions.includes('dismiss') ===
                            (i >= 4 && i <= 6),
                        `Example ${i}.${j}: accurate dismiss action: ${entry.actions}`
                    );
                    assert(
                        alert.textContent.replace(/\s+/g, ' ').trim() ===
                            window.checks.vanilla[i][j].text,
                        `Example ${i}.${j}: same content`
                    );
                    const bounds = alert.getBoundingClientRect();
                    assert(
                        Math.abs(
                            bounds.width - window.checks.vanilla[i][j].width
                        ) < 2 &&
                            Math.abs(
                                bounds.height -
                                    window.checks.vanilla[i][j].height
                            ) < 2,
                        `Example ${i}.${j}: same layout`
                    );
                }
                const copied = card
                    .querySelector('[data-clipboard-content-agentic]')
                    .getAttribute('data-clipboard-content-agentic');
                assert(
                    copied.includes('definePrimitive') &&
                        copied.includes('createAgent') &&
                        !copied.includes('simulateAgent'),
                    `Example ${i}: standalone adapter in copied code`
                );
            }
            return `${passed.length} initial checks passed`;
        }, process.argv.includes('--mutate-layout'))
    );
    console.log(
        await evaluate(async () => {
            const { assert, until, cards, frame, doc, roots, agents } =
                window.checks;
            const traces = cards.map(() => []);
            for (const [i, card] of cards.entries()) {
                roots(card).forEach((root) =>
                    root.addEventListener('openchange', (event) =>
                        traces[i].push(event.detail)
                    )
                );
                card.querySelector('.toggle-agents').click();
            }
            await until(
                () =>
                    cards.every((card) =>
                        doc(card).querySelector(
                            '.docs-agent-highlight:not([hidden])'
                        )
                    ),
                'visible selections'
            );
            for (const card of cards) {
                const overlay = doc(card).querySelector(
                    '.docs-agent-highlight'
                );
                assert(
                    overlay.querySelectorAll('.docs-agent-highlight-handle')
                        .length === 4,
                    'Four selection handles'
                );
                assert(
                    overlay.textContent.includes('Agent'),
                    'Agent cursor label'
                );
                assert(
                    frame(card).contentWindow.getComputedStyle(overlay)
                        .pointerEvents === 'none',
                    'Overlay does not block input'
                );
            }
            await until(
                () =>
                    cards.every(
                        (card) =>
                            card
                                .querySelector('.toggle-agents')
                                .getAttribute('aria-pressed') === 'false'
                    ),
                'simulations finished',
                20000
            );
            for (const [i, card] of cards.entries()) {
                assert(
                    !doc(card).querySelector('.docs-agent-highlight'),
                    `Example ${i}: overlay cleaned up`
                );
                assert(
                    roots(card).every(
                        (root) =>
                            root.api.isOpen() && root.getClientRects().length
                    ),
                    `Example ${i}: alerts restored`
                );
                assert(
                    traces[i].filter(
                        (event) => !event.value && event.source === 'agent'
                    ).length === (i >= 4 && i <= 6 ? 5 : 0),
                    `Example ${i}: actual agent dismissals`
                );
            }
            const card = cards[4];
            const alert = roots(card)[0];
            const cancel = (event) => event.preventDefault();
            alert.addEventListener('openchange', cancel);
            const entry = (await agents[4].snapshot())[0];
            await agents[4].act({
                steps: [{ ref: entry.ref, action: 'dismiss' }],
            });
            assert(
                alert.api.isOpen() && alert.getClientRects().length,
                'Cancelled change keeps alert visible'
            );
            alert.removeEventListener('openchange', cancel);
            await agents[4].act({
                steps: [{ ref: entry.ref, action: 'dismiss' }],
            });
            assert(
                !alert.api.isOpen() && !alert.getClientRects().length,
                'Agent dismissal hides the alert'
            );
            assert(
                !(await agents[4].snapshot()).some(
                    (item) => item.label === entry.label
                ),
                'Dismissed alert leaves snapshot'
            );
            alert.api.restore();
            await until(
                () => alert.getClientRects().length,
                'restored alert rendered'
            );
            frame(card).focus();
            alert.querySelector('button[aria-label="Close"]').focus();
            assert(
                doc(card).activeElement ===
                    alert.querySelector('button[aria-label="Close"]'),
                'Close button receives keyboard focus'
            );
            return 'Simulation, snapshots and cancellation passed';
        })
    );
    for (const [key, code, virtual] of [
        ['Enter', 'Enter', 13],
        [' ', 'Space', 32],
    ]) {
        await call('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key,
            code,
            windowsVirtualKeyCode: virtual,
            text: key === 'Enter' ? '\r' : ' ',
        });
        await call('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key,
            code,
            windowsVirtualKeyCode: virtual,
        });
        console.log(
            await evaluate(
                async (index) => {
                    const { assert, until, cards, doc, roots } = window.checks;
                    const alerts = roots(cards[4]);
                    await until(
                        () => !alerts[index].api.isOpen(),
                        'keyboard dismissal'
                    );
                    await until(
                        () =>
                            doc(cards[4]).activeElement ===
                            alerts[index + 1].querySelector(
                                'button[aria-label="Close"]'
                            ),
                        'focus recovery'
                    );
                    assert(
                        !alerts[index].getClientRects().length,
                        'Keyboard dismissal hides alert'
                    );
                    return `Keyboard dismissal ${
                        index + 1
                    } and focus recovery passed`;
                },
                key === 'Enter' ? 0 : 1
            )
        );
    }
    console.log(
        await evaluate(async () => {
            const { assert, until, delay, cards, frame, doc, roots } =
                window.checks;
            const card = cards[4];
            roots(card).forEach((root) => root.api.restore());
            card.querySelector('.toggle-agents').click();
            await until(
                () => roots(card).some((root) => !root.api.isOpen()),
                'first dismissal'
            );
            card.querySelector('.toggle-agents').click();
            await until(
                () => !doc(card).querySelector('.docs-agent-highlight'),
                'cancel cleanup'
            );
            assert(
                roots(card).every((root) => root.api.isOpen()),
                'Cancellation restores only preview dismissals'
            );
            roots(card)[0].querySelector('button').click();
            card.querySelector('.toggle-agents').click();
            await until(
                () =>
                    doc(card).querySelector(
                        '.docs-agent-highlight:not([hidden])'
                    ),
                'replay'
            );
            const button = roots(card)[1].querySelector('button');
            button.dispatchEvent(
                new (frame(card).contentWindow.PointerEvent)('pointerdown', {
                    bubbles: true,
                })
            );
            button.click();
            await delay(50);
            assert(
                !roots(card)[0].api.isOpen() && !roots(card)[1].api.isOpen(),
                'Manual dismissals survive replay and takeover'
            );
            assert(
                card
                    .querySelector('.toggle-agents')
                    .getAttribute('aria-pressed') === 'false',
                'Manual input stops preview'
            );
            card.querySelector('[data-toggle-html-code]').click();
            await until(
                () => doc(card).querySelector('[data-dismiss-target]'),
                'vanilla restored'
            );
            assert(
                !frame(card).contentWindow.FlowbiteUISDK,
                'Switching to HTML unloads SDK'
            );
            const vanillaAlert = doc(card).querySelector('[role="alert"]');
            vanillaAlert.querySelector('[data-dismiss-target]').click();
            await until(
                () => !vanillaAlert.getClientRects().length,
                'vanilla dismissal'
            );
            cancelAnimationFrame(window.checks.heightFrame);
            window.checks.heightSamples.forEach((samples, index) => {
                assert(
                    Math.max(...samples) - Math.min(...samples) <= 1,
                    `Example ${index}: height stays fixed during switching, simulation and replay (${Math.min(
                        ...samples
                    )}–${Math.max(...samples)}px)`
                );
            });
            document.documentElement.dataset.theme = 'playful';
            card.querySelector('[data-toggle-agentic-code]').click();
            await until(
                () =>
                    typeof frame(card).contentWindow.simulateAgent ===
                    'function',
                'SDK returns'
            );
            card.querySelector('.toggle-rtl').click();
            assert(doc(card).documentElement.dir === 'rtl', 'RTL supported');
            card.querySelector('.toggle-agents').click();
            await until(
                () =>
                    doc(card).querySelector(
                        '.docs-agent-highlight:not([hidden])'
                    ),
                'themed selection'
            );
            const probe = doc(card).createElement('span');
            probe.style.color = 'var(--color-brand)';
            doc(card).body.append(probe);
            assert(
                frame(card).contentWindow.getComputedStyle(probe).color ===
                    frame(card).contentWindow.getComputedStyle(
                        doc(card).querySelector('.docs-agent-highlight')
                    ).color,
                'Selection uses theme brand color'
            );
            probe.remove();
            card.querySelector('.toggle-dark-state-example').click();
            await until(
                () => doc(card).documentElement.classList.contains('dark'),
                'dark mode'
            );
            assert(
                card
                    .querySelector('.toggle-agents')
                    .getAttribute('aria-pressed') === 'false',
                'Dark mode cancels preview'
            );
            return `${window.checks.passed.length} alert checks passed`;
        })
    );
    await call('Page.navigate', {
        url: origin + '/docs/components/accordion/',
    });
    console.log(
        await evaluate(async () => {
            const wait = async (check) => {
                const start = performance.now();
                while (!check()) {
                    if (performance.now() - start > 15000)
                        throw new Error('Accordion timed out');
                    await new Promise((done) => setTimeout(done, 25));
                }
            };
            await wait(
                () =>
                    document.readyState === 'complete' &&
                    document
                        .querySelector('[data-toggle-html-code]')
                        .classList.contains('!bg-neutral-tertiary')
            );
            const cards = [...document.querySelectorAll('.code-example')];
            if (cards.length !== 7)
                throw new Error('Accordion examples changed');
            cards.forEach((card) =>
                card.querySelector('.toggle-agents').click()
            );
            await wait(() =>
                cards.every((card) =>
                    card
                        .querySelector('iframe')
                        .contentDocument.querySelector('.docs-agent-highlight')
                )
            );
            await wait(() =>
                cards.every(
                    (card) =>
                        card
                            .querySelector('.toggle-agents')
                            .getAttribute('aria-pressed') === 'false'
                )
            );
            for (const card of cards) {
                const doc = card.querySelector('iframe').contentDocument;
                if (
                    [...doc.querySelectorAll('ui-accordion')].some(
                        (root) => root.value.length
                    )
                )
                    throw new Error('Accordion sequence incomplete');
                if (doc.querySelector('.docs-agent-highlight'))
                    throw new Error('Accordion overlay not cleaned up');
            }
            return 'All seven accordion previews passed';
        })
    );
    assert.deepEqual(errors, [], 'No browser errors');
} finally {
    if (send) await send('Browser.close').catch(() => {});
    socket?.close();
    chrome.kill();
    if (chrome.exitCode === null && chrome.signalCode === null)
        await new Promise((done) => chrome.once('exit', done));
    await rm(profile, { recursive: true, force: true });
    await new Promise((done) => server.close(done));
}
