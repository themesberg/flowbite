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
const profile = await mkdtemp(join(tmpdir(), 'flowbite-form-controls-test-'));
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

    if (process.argv.includes('--dark')) {
        await call('Page.addScriptToEvaluateOnNewDocument', {
            source: `try { localStorage.setItem('color-theme', 'dark'); localStorage.setItem('css-theme', 'playful'); } catch {}`,
        });
    }
    const routes = [
        ['plugins/wysiwyg', 10],
        ['plugins/charts', 15],
        ['plugins/datatables', 7],
        ['typography/headings', 15],
        ['typography/paragraphs', 15],
        ['typography/blockquote', 12],
        ['typography/images', 16],
        ['typography/lists', 11],
        ['typography/links', 8],
        ['typography/text', 21],
        ['typography/hr', 5],
    ];
    const width = Number(
        process.argv.find((arg) => arg.startsWith('--width='))?.split('=')[1] ||
            1440
    );
    const filter = process.argv
        .find((arg) => arg.startsWith('--page='))
        ?.split('=')[1];
    await call('Emulation.setDeviceMetricsOverride', {
        width,
        height: 1000,
        deviceScaleFactor: 1,
        mobile: false,
    });
    for (const [route, count] of routes.filter(
        ([route]) => !filter || route.includes(filter)
    )) {
        await call('Page.navigate', { url: `${origin}/docs/${route}/` });
        const result = await evaluate(
            async (count, route) => {
                const sleep = (ms) =>
                    new Promise((resolve) => setTimeout(resolve, ms));
                const until = async (test, label) => {
                    for (let i = 0; i < 600; i++) {
                        if (test()) return;
                        await sleep(25);
                    }
                    throw new Error('Timed out: ' + label);
                };
                const fail = (condition, message) => {
                    if (!condition) throw new Error(message);
                };
                const frame = (card) => card.querySelector('.iframe-code');
                await until(
                    () =>
                        document.querySelectorAll(
                            'template[data-agentic-markup]'
                        ).length === count &&
                        [...document.querySelectorAll('.iframe-code')].every(
                            (frame) =>
                                frame.dataset.agenticPreview &&
                                frame.contentDocument?.documentElement?.dataset
                                    .loaded
                        ),
                    'native load'
                );
                const cards = [
                    ...document.querySelectorAll(
                        'template[data-agentic-markup]'
                    ),
                ].map((template) => template.parentElement);
                const signature = (doc) =>
                    [
                        ...doc.querySelectorAll(
                            '#exampleWrapper h1,#exampleWrapper h2,#exampleWrapper h3,#exampleWrapper h4,#exampleWrapper p,#exampleWrapper img,#exampleWrapper button,#exampleWrapper input,#exampleWrapper table,#exampleWrapper .apexcharts-svg,#exampleWrapper .tiptap'
                        ),
                    ]
                        .filter((el) => el.getBoundingClientRect().width > 0)
                        .map((el) => {
                            const css = doc.defaultView.getComputedStyle(el),
                                rect = el.getBoundingClientRect();
                            return [
                                el.localName,
                                css.display,
                                css.fontSize,
                                el.localName === 'img' ? '' : css.color,
                                css.backgroundColor,
                                Math.round(rect.width),
                            ];
                        });
                const initial = [];
                for (const card of cards) {
                    const win = frame(card).contentWindow;
                    await win.docsPluginReady;
                    await win.document.fonts.ready;
                    await Promise.all(
                        [...win.document.images].map((img) =>
                            img.decode().catch(() => {})
                        )
                    );
                    initial.push(signature(win.document));
                    card.querySelector('[data-toggle-agentic-code]').click();
                }
                await until(
                    () =>
                        cards.every(
                            (card) =>
                                frame(card).contentWindow.simulateAgent &&
                                !card.querySelector(
                                    '.docs-agent-preview-pending'
                                )
                        ),
                    'SDK swap'
                );
                const results = [];
                for (let index = 0; index < cards.length; index++) {
                    const card = cards[index],
                        iframe = frame(card),
                        win = iframe.contentWindow,
                        doc = win.document;
                    await win.agenticPreviewReady;
                    const name =
                        doc.querySelector('[data-plugin-example]')?.dataset
                            .pluginExample ||
                        card.querySelector('template').dataset
                            .agenticComponent +
                            ':' +
                            index;
                    const actual = signature(doc);
                    fail(
                        JSON.stringify(initial[index]) ===
                            JSON.stringify(actual),
                        'Native appearance changed: ' +
                            name +
                            '\n' +
                            JSON.stringify({
                                before: initial[index],
                                after: actual,
                            })
                    );
                    const kind = route.startsWith('typography/')
                        ? 'flowbite-typography'
                        : {
                              wysiwyg: 'flowbite-editor',
                              charts: 'flowbite-chart',
                              datatables: 'flowbite-datatable',
                          }[route.split('/')[1]];
                    const agent = win.FlowbiteUISDK.createAgent();
                    const before = (await agent.query({ kind }))[0];
                    fail(before, 'Missing snapshot: ' + name);
                    if (kind === 'flowbite-typography')
                        fail(
                            before.value.blocks.length ||
                                before.value.links.length ||
                                before.value.images.length,
                            'Empty typography: ' + name
                        );
                    else
                        fail(
                            before.value.ready,
                            'Plugin not connected: ' + name
                        );
                    if (kind === 'flowbite-datatable')
                        fail(
                            before.value.columns.every(
                                (column) =>
                                    column.label &&
                                    column.label !== '[object Object]'
                            ) &&
                                before.value.rows.every((row) =>
                                    row.cells.every(
                                        (cell) => cell !== '[object Object]'
                                    )
                                ),
                            'Table text is not readable: ' + name
                        );
                    if (!route.startsWith('typography/')) {
                        const host = doc.querySelector(kind);
                        const instance = win.docsPluginInstance;
                        let eventSource;
                        const cancel = (event) => {
                            eventSource = event.detail.source;
                            event.preventDefault();
                        };
                        const action =
                            kind === 'flowbite-editor'
                                ? 'insertText'
                                : kind === 'flowbite-chart'
                                ? before.value.canToggleSeries
                                    ? 'setSeriesVisible'
                                    : 'selectDataPoint'
                                : 'setPerPage';
                        const args =
                            kind === 'flowbite-editor'
                                ? ['Cancelled edit']
                                : kind === 'flowbite-chart'
                                ? before.value.canToggleSeries
                                    ? [0, false]
                                    : [0, 0]
                                : [2];
                        if (
                            kind !== 'flowbite-chart' ||
                            before.value.canToggleSeries ||
                            before.value.canSelectPoint
                        ) {
                            host.addEventListener('action', cancel);
                            const cancelled = await agent.act({
                                steps: [{ ref: before.ref, action, args }],
                            });
                            host.removeEventListener('action', cancel);
                            fail(
                                cancelled.ok && eventSource === 'agent',
                                'Cancelable source event failed: ' + name
                            );
                            fail(
                                JSON.stringify(before.value) ===
                                    JSON.stringify(
                                        (await agent.query({ kind }))[0].value
                                    ),
                                'Cancelled action mutated state: ' + name
                            );
                        }
                        const invalid = await agent.act({
                            steps: [
                                {
                                    ref: before.ref,
                                    action:
                                        kind === 'flowbite-editor'
                                            ? 'selectText'
                                            : kind === 'flowbite-chart'
                                            ? 'selectDataPoint'
                                            : 'setPage',
                                    args: [-1, -1],
                                },
                            ],
                        });
                        fail(!invalid.ok, 'Invalid action succeeded: ' + name);
                        if (kind === 'flowbite-editor') {
                            const state = instance.state;
                            instance.commands.insertContent({
                                type: 'text',
                                text: 'Native edit',
                            });
                            fail(
                                (
                                    await agent.query({ kind })
                                )[0].value.text.includes('Native edit'),
                                'Native edits not in snapshot: ' + name
                            );
                            instance.view.updateState(state);
                            host.api.sync();
                            instance.setEditable(false);
                            fail(
                                !(
                                    await agent.act({
                                        steps: [
                                            {
                                                ref: before.ref,
                                                action: 'insertText',
                                                args: ['Blocked'],
                                            },
                                        ],
                                    })
                                ).ok,
                                'Read-only editor accepted input'
                            );
                            instance.setEditable(true);
                            host.api.sync();
                        }
                    }
                    const height = iframe.getBoundingClientRect().height;
                    const heights = [];
                    const tooltips = new Set();
                    const hoveredSeries = new Set();
                    const toolbarClicks = [];
                    const onMove = (event) => {
                        const series =
                            event.target.closest?.('.apexcharts-series');
                        if (series)
                            hoveredSeries.add(
                                series.getAttribute('data:realIndex')
                            );
                    };
                    const onToolbarClick = (event) => {
                        const button = event.target.closest?.(
                            'button[data-plugin-control]'
                        );
                        if (button && kind === 'flowbite-editor')
                            toolbarClicks.push({
                                id: button.id,
                                marks: ['bold', 'italic', 'underline'].filter(
                                    (mark) =>
                                        win.docsPluginInstance.isActive(mark)
                                ),
                                selection:
                                    win.docsPluginInstance.state.selection.to -
                                    win.docsPluginInstance.state.selection.from,
                            });
                    };
                    doc.addEventListener('mousemove', onMove);
                    doc.addEventListener('click', onToolbarClick);
                    const interval = setInterval(() => {
                        heights.push(iframe.getBoundingClientRect().height);
                        const tooltip = doc.querySelector(
                            '.apexcharts-tooltip.apexcharts-active'
                        );
                        if (
                            tooltip &&
                            Number(win.getComputedStyle(tooltip).opacity) > 0
                        ) {
                            const text = tooltip.innerText.trim();
                            if (text) tooltips.add(text);
                        }
                    }, 12);
                    const originalTimeout = win.setTimeout.bind(win);
                    win.setTimeout = (fn, delay, ...args) =>
                        originalTimeout(
                            fn,
                            delay >= 400 && delay <= 700 ? 15 : delay,
                            ...args
                        );
                    await win.simulateAgent(new win.AbortController().signal);
                    await sleep(100);
                    clearInterval(interval);
                    doc.removeEventListener('mousemove', onMove);
                    doc.removeEventListener('click', onToolbarClick);
                    if (kind === 'flowbite-chart') {
                        fail(
                            tooltips.size >= 3,
                            'Expected three distinct native tooltips: ' +
                                name +
                                ' ' +
                                JSON.stringify([...tooltips])
                        );
                        fail(
                            hoveredSeries.size >=
                                Math.min(3, before.value.series.length),
                            'Did not hover multiple datasets: ' + name
                        );
                        fail(
                            !doc.querySelector(
                                '.apexcharts-tooltip.apexcharts-active'
                            ),
                            'Tooltip remained after completion: ' + name
                        );
                    }
                    if (
                        [
                            'wysiwyg/default-text-editor',
                            'wysiwyg/text-formatting',
                        ].includes(name)
                    ) {
                        for (const mark of ['bold', 'italic', 'underline']) {
                            const id =
                                'toggle' +
                                mark[0].toUpperCase() +
                                mark.slice(1) +
                                'Button';
                            fail(
                                toolbarClicks.some(
                                    (click) =>
                                        click.id === id &&
                                        click.marks.includes(mark) &&
                                        click.selection > 0
                                ),
                                'Toolbar did not format selected text: ' +
                                    name +
                                    ' ' +
                                    mark
                            );
                        }
                    }
                    const after = (await agent.query({ kind }))[0];
                    fail(
                        JSON.stringify(before.value) ===
                            JSON.stringify(after.value),
                        'State not restored: ' +
                            name +
                            '\n' +
                            JSON.stringify({
                                before: before.value,
                                after: after.value,
                            })
                    );
                    fail(
                        heights.every((value) => Math.abs(value - height) < 2),
                        'Height changed: ' +
                            name +
                            ' ' +
                            height +
                            ' -> ' +
                            JSON.stringify([...new Set(heights)])
                    );
                    fail(
                        !doc.querySelector('.docs-agent-highlight'),
                        'Highlight did not clear: ' + name
                    );
                    const abort = new win.AbortController();
                    const stopped = win.simulateAgent(abort.signal);
                    if (kind === 'flowbite-chart') {
                        await until(
                            () =>
                                doc.querySelector(
                                    '.apexcharts-tooltip.apexcharts-active'
                                ),
                            'tooltip before cancellation: ' + name
                        );
                    } else if (
                        [
                            'wysiwyg/default-text-editor',
                            'wysiwyg/text-formatting',
                        ].includes(name)
                    ) {
                        await until(
                            () => win.docsPluginInstance.isActive('bold'),
                            'formatting before cancellation: ' + name
                        );
                    } else await sleep(20);
                    abort.abort();
                    await stopped;
                    await sleep(150);
                    fail(
                        !doc.querySelector(
                            '.apexcharts-tooltip.apexcharts-active'
                        ),
                        'Tooltip remained after cancellation: ' + name
                    );
                    fail(
                        JSON.stringify(before.value) ===
                            JSON.stringify(
                                (await agent.query({ kind }))[0].value
                            ),
                        'Cancelled state not restored: ' + name
                    );
                    results.push(name);
                }
                return { route, count: results.length, width: innerWidth };
            },
            count,
            route
        );
        console.log(JSON.stringify(result));
        assert.deepEqual(errors, [], 'No browser exceptions');
    }
    console.log('Plugin and typography previews passed.');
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
