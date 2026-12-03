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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-avatars-test-'));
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
    await call('Page.navigate', { url: origin + '/docs/components/avatar/' });
    console.log(
        await evaluate(async () => {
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
                        ?.classList.contains('!bg-neutral-tertiary'),
                'docs initialized'
            );
            const cards = [...document.querySelectorAll('.code-example')];
            const frame = (card) => card.querySelector('iframe');
            const doc = (card) => frame(card).contentDocument;
            const avatars = (card) => [
                ...doc(card).querySelectorAll('ui-avatar'),
            ];
            const bounds = (el) => {
                const box = el.getBoundingClientRect();
                return {
                    width: box.width,
                    height: box.height,
                    left: box.left,
                    top: box.top,
                };
            };
            assert(cards.length === 10, 'All ten avatar examples');
            await until(
                () =>
                    cards.every(
                        (card) =>
                            doc(card)?.readyState === 'complete' &&
                            frame(card).offsetHeight > 0 &&
                            [...doc(card).images].every((img) => img.complete)
                    ),
                'vanilla examples loaded'
            );
            await delay(600);
            const original = cards.map((card, index) => {
                const page = doc(card);
                const items =
                    index === 2 || index === 3
                        ? [page.querySelector('#exampleWrapper > div')]
                        : [...page.querySelectorAll('img')];
                if (index === 6) items.push(page.querySelector('a'));
                return items.map(bounds);
            });
            const heightSamples = cards.map(() => []);
            const sample = () => {
                cards.forEach((card, index) =>
                    heightSamples[index].push(frame(card).offsetHeight)
                );
                window.checks.heightFrame = requestAnimationFrame(sample);
            };
            window.checks = {
                assert,
                passed,
                delay,
                until,
                cards,
                frame,
                doc,
                avatars,
                bounds,
                heightSamples,
            };
            sample();
            for (const [index, card] of cards.entries()) {
                assert(
                    card.querySelectorAll('[role="tab"]').length === 3,
                    `Example ${index}: three code tabs`
                );
                assert(
                    !frame(card).contentWindow.FlowbiteUISDK,
                    `Example ${index}: vanilla runtime initially`
                );
                const code = card
                    .querySelector('[data-clipboard-content-javascript]')
                    .getAttribute('data-clipboard-content-javascript');
                assert(
                    code.includes(
                        index === 4
                            ? 'initTooltips'
                            : index === 8
                            ? 'initDropdowns'
                            : 'does not require JavaScript'
                    ),
                    `Example ${index}: correct vanilla JavaScript`
                );
                card.querySelector('[data-toggle-agentic-code]').click();
                assert(
                    card
                        .querySelector('[data-code-wrapper]')
                        .classList.contains('max-h-72'),
                    `Example ${index}: SDK code stays collapsed`
                );
            }
            await until(
                () =>
                    cards.every(
                        (card) =>
                            typeof frame(card).contentWindow.simulateAgent ===
                                'function' &&
                            avatars(card).every((avatar) =>
                                avatar.hasAttribute('data-loading-status')
                            ) &&
                            [...doc(card).images].every((img) => img.complete)
                    ),
                'SDK examples ready'
            );
            const expected = [2, 1, 1, 1, 3, 4, 8, 1, 1, 6];
            const agents = cards.map((card) =>
                frame(card).contentWindow.FlowbiteUISDK.createAgent()
            );
            window.checks.agents = agents;
            for (const [index, card] of cards.entries()) {
                const entries = (await agents[index].snapshot()).filter(
                    (item) => item.component === 'avatar'
                );
                assert(
                    entries.length === expected[index],
                    `Example ${index}: every avatar is discoverable (${entries.length})`
                );
                assert(
                    new Set(entries.map((entry) => entry.label)).size ===
                        entries.length,
                    `Example ${index}: unique profile labels`
                );
                for (const [item, avatar] of avatars(card).entries()) {
                    assert(
                        entries.some(
                            (entry) =>
                                entry.label ===
                                avatar.getAttribute('aria-label')
                        ),
                        `Example ${index}.${item}: accessible name in snapshot`
                    );
                    const box = bounds(avatar);
                    const before = original[index][item];
                    assert(
                        Math.abs(box.width - before.width) < 1 &&
                            Math.abs(box.height - before.height) < 1 &&
                            Math.abs(box.left - before.left) < 1 &&
                            Math.abs(box.top - before.top) < 1,
                        `Example ${index}.${item}: unchanged layout ${JSON.stringify(
                            before
                        )} -> ${JSON.stringify(box)}`
                    );
                }
                assert(
                    entries.every((entry) => entry.actions.length === 0),
                    `Example ${index}: static avatars have no invented actions`
                );
                const copy = card
                    .querySelector('[data-clipboard-content-agentic]')
                    .getAttribute('data-clipboard-content-agentic');
                assert(
                    copy.includes("import '@ui-sdk/web/avatar'") &&
                        copy.includes('createAgent') &&
                        !copy.includes('simulateAgent'),
                    `Example ${index}: standalone copyable SDK code`
                );
            }
            const statuses = (await agents[5].snapshot())
                .map((entry) => entry.label)
                .join(' ');
            assert(
                statuses.includes('online') && statuses.includes('offline'),
                'Status indicators have readable labels'
            );
            assert(
                avatars(cards[2])[0]
                    .querySelector('ui-avatar-fallback')
                    .getClientRects().length,
                'Placeholder icon shown without an image'
            );
            assert(
                avatars(cards[3])[0]
                    .querySelector('ui-avatar-fallback')
                    .getClientRects().length,
                'Placeholder initials shown without an image'
            );
            assert(
                frame(cards[8]).offsetHeight >= 320,
                'Dropdown keeps reserved menu space'
            );
            return `${passed.length} initial avatar checks passed`;
        })
    );
    console.log(
        await evaluate(async () => {
            const { assert, until, delay, cards, frame, doc, agents } =
                window.checks;
            const changes = [];
            const actions = [];
            for (const card of cards) {
                doc(card)
                    .querySelectorAll('ui-menu, ui-tooltip')
                    .forEach((popup) => {
                        popup.addEventListener('openchange', (event) =>
                            changes.push({
                                tag: popup.localName,
                                ...event.detail,
                            })
                        );
                        popup.addEventListener('action', (event) =>
                            actions.push(event.detail)
                        );
                    });
                card.querySelector('.toggle-agents').click();
            }
            await until(
                () =>
                    cards.every((card) =>
                        doc(card).querySelector(
                            '.docs-agent-highlight:not([hidden])'
                        )
                    ),
                'selection overlays'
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
                    'Agent collaborator label'
                );
                const cursor = overlay
                    .querySelector('.docs-agent-highlight-cursor')
                    .getBoundingClientRect();
                const selected = overlay.getBoundingClientRect();
                assert(
                    cursor.top >= selected.bottom - 12 &&
                        cursor.left >= selected.right - 12,
                    'Avatar cursor sits at the lower-right corner'
                );
                assert(
                    cursor.bottom <= doc(card).documentElement.clientHeight,
                    'Avatar cursor fits inside preview'
                );
                const badge = overlay
                    .querySelector('.docs-agent-highlight-dimensions')
                    .getBoundingClientRect();
                assert(
                    cursor.left >= badge.right + 7,
                    'Cursor and size badge have a visible gap'
                );
                assert(
                    frame(card).contentWindow.getComputedStyle(overlay)
                        .pointerEvents === 'none',
                    'Selection does not block input'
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
                'simulations complete',
                20000
            );
            assert(
                changes.filter(
                    (event) =>
                        event.tag === 'ui-tooltip' &&
                        event.source === 'agent' &&
                        event.value
                ).length === 3,
                'All three tooltips opened by real agent actions'
            );
            assert(
                changes.some(
                    (event) =>
                        event.tag === 'ui-menu' &&
                        event.source === 'agent' &&
                        event.value
                ),
                'User menu opened by the agent'
            );
            assert(
                actions.some(
                    (event) =>
                        event.value === 'settings' && event.source === 'agent'
                ),
                `Agent selects Settings: ${JSON.stringify(actions)}`
            );
            assert(
                cards.every(
                    (card) => !doc(card).querySelector('.docs-agent-highlight')
                ),
                'All overlays cleaned up'
            );
            assert(
                [...doc(cards[4]).querySelectorAll('ui-tooltip')].every(
                    (tooltip) => !tooltip.api.isOpen()
                ),
                'Tooltips restored closed'
            );
            const menu = doc(cards[8]).querySelector('ui-menu');
            assert(menu.api.isOpen(), 'Originally open dropdown restored');

            // Cancel during the sequence and let the next human click win.
            const card = cards[8];
            card.querySelector('.toggle-agents').click();
            await until(() => !menu.api.isOpen(), 'menu closes before replay');
            card.querySelector('.toggle-agents').click();
            await until(
                () => !doc(card).querySelector('.docs-agent-highlight'),
                'cancellation cleanup'
            );
            assert(
                menu.api.isOpen(),
                'Cancellation restores initial menu state'
            );
            card.querySelector('.toggle-agents').click();
            await until(
                () =>
                    doc(card).querySelector(
                        '.docs-agent-highlight:not([hidden])'
                    ),
                'replay starts'
            );
            const trigger = menu.querySelector('button');
            trigger.dispatchEvent(
                new (frame(card).contentWindow.PointerEvent)('pointerdown', {
                    bubbles: true,
                })
            );
            trigger.click();
            await delay(100);
            assert(!menu.api.isOpen(), 'Human click keeps final menu state');
            assert(
                card
                    .querySelector('.toggle-agents')
                    .getAttribute('aria-pressed') === 'false',
                'Manual interaction stops simulation'
            );

            // Image failures and recovery must never resize the example.
            const avatar = doc(cards[0]).querySelector('ui-avatar');
            const img = avatar.querySelector('img');
            const src = img.src;
            const size = frame(cards[0]).offsetHeight;
            img.src = 'data:image/png;base64,invalid';
            await until(
                () => avatar.dataset.loadingStatus === 'error',
                'failed image'
            );
            assert(
                avatar.querySelector('ui-avatar-fallback').getClientRects()
                    .length,
                'Failed image displays initials'
            );
            assert(
                frame(cards[0]).offsetHeight === size,
                'Fallback preserves height'
            );
            img.src = src;
            await until(
                () => avatar.dataset.loadingStatus === 'loaded',
                'image recovers'
            );
            assert(
                !avatar.querySelector('ui-avatar-fallback').getClientRects()
                    .length,
                'Loaded image hides fallback'
            );
            assert(
                (await agents[0].snapshot()).some(
                    (entry) => entry.label === avatar.getAttribute('aria-label')
                ),
                'Profile remains discoverable after image recovery'
            );

            cancelAnimationFrame(window.checks.heightFrame);
            window.checks.heightSamples.forEach((samples, index) => {
                assert(
                    Math.max(...samples) - Math.min(...samples) <= 1,
                    `Example ${index}: stable height (${Math.min(
                        ...samples
                    )}–${Math.max(...samples)}px)`
                );
            });
            frame(card).focus();
            trigger.focus();
            return 'Agent actions, cancellation, image fallback and stable height passed';
        })
    );
    const key = async (key, code, windowsVirtualKeyCode) => {
        await call('Input.dispatchKeyEvent', {
            type: 'keyDown',
            key,
            code,
            windowsVirtualKeyCode,
        });
        await call('Input.dispatchKeyEvent', {
            type: 'keyUp',
            key,
            code,
            windowsVirtualKeyCode,
        });
    };
    await key('ArrowDown', 'ArrowDown', 40);
    console.log(
        await evaluate(async () => {
            const { assert, until, cards, doc } = window.checks;
            const page = doc(cards[8]);
            await until(
                () => page.querySelector('ui-menu').api.isOpen(),
                'keyboard opens menu'
            );
            await until(
                () => page.activeElement?.getAttribute('value') === 'dashboard',
                'first menu item focus'
            );
            assert(
                page.activeElement.getAttribute('value') === 'dashboard',
                'Keyboard opens menu and focuses first item'
            );
            return 'Keyboard menu opening passed';
        })
    );
    await key('ArrowDown', 'ArrowDown', 40);
    assert.equal(
        await evaluate(() =>
            window.checks
                .doc(window.checks.cards[8])
                .activeElement.getAttribute('value')
        ),
        'settings'
    );
    await key('Escape', 'Escape', 27);
    console.log(
        await evaluate(async () => {
            const { assert, until, cards, doc, frame } = window.checks;
            const page = doc(cards[8]);
            await until(
                () => !page.querySelector('ui-menu').api.isOpen(),
                'Escape closes menu'
            );
            assert(
                page.activeElement ===
                    page.querySelector('ui-menu-trigger button'),
                'Escape returns focus to trigger'
            );
            const tooltipPage = doc(cards[4]);
            frame(cards[4]).focus();
            tooltipPage.querySelector('ui-tooltip-trigger button').focus();
            await until(
                () => tooltipPage.querySelector('ui-tooltip').api.isOpen(),
                'tooltip opens on focus'
            );
            assert(
                tooltipPage.querySelector('ui-tooltip-content').getClientRects()
                    .length,
                'Keyboard focus shows tooltip'
            );
            return 'Keyboard navigation, focus recovery and tooltip passed';
        })
    );
    await key('Escape', 'Escape', 27);
    console.log(
        await evaluate(async () => {
            const { assert, until, delay, cards, doc, frame } = window.checks;
            await until(
                () => !doc(cards[4]).querySelector('ui-tooltip').api.isOpen(),
                'Escape closes tooltip'
            );
            const card = cards[9];
            document.documentElement.dataset.theme = 'playful';
            card.querySelector('.toggle-mobile-view').click();
            await until(
                () =>
                    typeof frame(card).contentWindow.simulateAgent ===
                        'function' && frame(card).offsetWidth <= 384,
                'mobile preview ready'
            );
            card.querySelector('.toggle-rtl').click();
            card.querySelector('.toggle-agents').click();
            await until(
                () =>
                    doc(card).querySelector(
                        '.docs-agent-highlight:not([hidden])'
                    ),
                'mobile selection'
            );
            await delay(100);
            assert(doc(card).documentElement.dir === 'rtl', 'RTL preserved');
            const page = doc(card);
            const overlay = page.querySelector('.docs-agent-highlight');
            for (const label of overlay.querySelectorAll(
                '.docs-agent-highlight-cursor, .docs-agent-highlight-dimensions'
            )) {
                const box = label.getBoundingClientRect();
                assert(
                    box.left >= 0 &&
                        box.right <= page.documentElement.clientWidth,
                    'Small-avatar selection labels stay in viewport'
                );
            }
            const cursorBox = overlay
                .querySelector('.docs-agent-highlight-cursor')
                .getBoundingClientRect();
            const badgeBox = overlay
                .querySelector('.docs-agent-highlight-dimensions')
                .getBoundingClientRect();
            assert(
                cursorBox.right + 7 <= badgeBox.left ||
                    badgeBox.right + 7 <= cursorBox.left,
                'Mobile RTL cursor never overlaps the size badge'
            );
            const probe = page.createElement('span');
            probe.style.color = 'var(--color-brand)';
            page.body.append(probe);
            assert(
                frame(card).contentWindow.getComputedStyle(overlay).color ===
                    frame(card).contentWindow.getComputedStyle(probe).color,
                'Highlight uses theme brand color'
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

            for (const card of cards)
                card.querySelector('[data-toggle-html-code]').click();
            await until(
                () =>
                    cards.every(
                        (card) =>
                            doc(card)?.readyState === 'complete' &&
                            !frame(card).contentWindow.FlowbiteUISDK
                    ),
                'vanilla restored'
            );
            const dropdown = doc(cards[8]);
            await until(
                () =>
                    dropdown.querySelector('#userDropdown').getClientRects()
                        .length,
                'vanilla dropdown initialized'
            );
            dropdown.querySelector('#avatarButton').click();
            await until(
                () =>
                    !dropdown.querySelector('#userDropdown').getClientRects()
                        .length,
                'vanilla dropdown closes'
            );
            assert(
                !cards.some((card) => doc(card).querySelector('ui-avatar')),
                'HTML tab restores original markup'
            );
            return `${window.checks.passed.length} avatar checks passed`;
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
