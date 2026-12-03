import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-ai-tools.js', import.meta.url),
    'utf8'
);

function runtime(globals = {}) {
    const context = vm.createContext(globals);
    vm.runInContext(source.replaceAll('export ', ''), context);
    return context;
}

test('Markdown loading preserves complete code, special characters, and Unicode', async () => {
    const markdown =
        '# Guide\n\n```html\n<ui-button>Save & continue</ui-button>\n```\n日本語\n';
    const context = runtime();
    let requested;
    const result = await context.fetchDocsMarkdown(
        '/docs/guide/index.md',
        async (url) => {
            requested = url;
            return { ok: true, text: async () => markdown };
        }
    );
    assert.equal(requested, '/docs/guide/index.md');
    assert.equal(result, markdown);
});

test('a failed Markdown request is not copied as page content', async () => {
    await assert.rejects(
        runtime().fetchDocsMarkdown('/missing.md', async () => ({ ok: false })),
        /Unable to load/
    );
});

test('an HTML fallback with HTTP 200 is rejected', async () => {
    await assert.rejects(
        runtime().fetchDocsMarkdown('/missing.md', async () => ({
            ok: true,
            text: async () => '<!doctype html><h1>Page not found</h1>',
        })),
        /not a documentation page/
    );
});

test('the Clipboard API receives the full Markdown without truncation', async () => {
    const markdown = `# Guide\n${'Long code example\n'.repeat(
        10000
    )}End of guide.`;
    let copied;
    const context = runtime({
        navigator: {
            clipboard: {
                writeText: async (value) => {
                    copied = value;
                },
            },
        },
    });
    await context.copyDocsText(markdown);
    assert.equal(copied, markdown);
});

function clipboardFallback({ clipboard, succeeds = true } = {}) {
    const events = [];
    const textarea = {
        style: {},
        focus: (options) => events.push(['focus', options.preventScroll]),
        select: () => events.push(['select']),
        remove: () => events.push(['remove']),
    };
    const context = runtime({
        navigator: { clipboard },
        document: {
            activeElement: {
                focus: (options) =>
                    events.push(['restore', options.preventScroll]),
            },
            createElement: () => textarea,
            body: { appendChild: () => events.push(['append']) },
            execCommand: (command) => {
                events.push([command]);
                return succeeds;
            },
        },
    });
    return { context, events, textarea };
}

test('copying falls back when Clipboard API access is denied and restores focus', async () => {
    const { context, events, textarea } = clipboardFallback({
        clipboard: {
            writeText: async () => {
                throw new Error('Permission denied');
            },
        },
    });
    await context.copyDocsText('# Page');
    assert.equal(textarea.value, '# Page');
    assert.deepEqual(events, [
        ['append'],
        ['focus', true],
        ['select'],
        ['copy'],
        ['remove'],
        ['restore', true],
    ]);
});

test('a failed fallback reports failure and still cleans up', async () => {
    const { context, events } = clipboardFallback({ succeeds: false });
    await assert.rejects(
        context.copyDocsText('# Page'),
        /Clipboard access is unavailable/
    );
    assert.deepEqual(events.slice(-2), [['remove'], ['restore', true]]);
});
