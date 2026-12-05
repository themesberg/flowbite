import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'flowbite-docs-versions-'));
const archive = join(temporary, 'v4');
const source = '232ebdb33a9e37b31b293b9988d89b862ee121e5';
after(() => rmSync(temporary, { recursive: true, force: true }));
const run = (command, args, cwd = root) =>
    execFileSync(command, args, {
        cwd,
        encoding: 'utf8',
        maxBuffer: 16 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
    });
run(process.execPath, ['scripts/prepare-v4-archive.mjs', archive]);

test('v4 archive preserves the pre-UI SDK component code and README', () => {
    const files = run('git', [
        'ls-tree',
        '-r',
        '--name-only',
        source,
        'src',
        'README.md',
    ])
        .trim()
        .split('\n');
    for (const file of files) {
        assert.equal(
            readFileSync(join(archive, file), 'utf8'),
            run('git', ['show', `${source}:${file}`]),
            file
        );
    }
    const docs = run('git', ['ls-tree', '-r', '--name-only', source, 'content'])
        .trim()
        .split('\n');
    for (const file of docs) {
        const original = run('git', ['show', `${source}:${file}`])
            .replaceAll(
                'https://flowbite.com/docs/',
                'https://v4.flowbite.com/docs/'
            )
            .replace(
                /https:\/\/flowbite\.s3\.amazonaws\.com\/(?:docs\/)?([a-zA-Z0-9_./-]+\.(?:png|jpg|svg))/g,
                '/docs/images/$1'
            );
        assert.equal(readFileSync(join(archive, file), 'utf8'), original, file);
    }
    const pkg = JSON.parse(readFileSync(join(archive, 'package.json'), 'utf8'));
    assert.equal(pkg.version, '4.0.2');
    assert.equal(pkg.private, true);
    assert.equal(pkg.dependencies['flowbite-datepicker'], '2.0.0');
    assert.equal(pkg.devDependencies['@ui-sdk/web'], undefined);
    assert.throws(
        () =>
            run(process.execPath, ['scripts/prepare-v4-archive.mjs', archive]),
        /Destination already exists/
    );
});

test('fresh v4 archives include every S3 image locally without changing the frozen examples', () => {
    const urls = new Set();
    const original = run('git', [
        'grep',
        '-h',
        '-I',
        '-o',
        '-E',
        'https://flowbite[.]s3[.]amazonaws[.]com/[a-zA-Z0-9_./-]+[.](png|jpg|svg)',
        source,
        '--',
        'content',
        'layouts',
        'src',
        'assets',
        'llms-full.txt',
    ]);
    for (const [, path] of original.matchAll(
        /https:\/\/flowbite\.s3\.amazonaws\.com\/(?:docs\/)?([a-zA-Z0-9_./-]+\.(?:png|jpg|svg))/g
    ))
        urls.add(path);
    assert.equal(urls.size, 51);
    for (const path of urls) {
        assert.deepEqual(
            readFileSync(join(archive, 'static/images', path)),
            readFileSync(join(root, 'static/images', path)),
            path
        );
    }
    assert.doesNotMatch(
        readFileSync(join(archive, 'llms-full.txt'), 'utf8'),
        /amazonaws\.com/
    );
});

test('v5 and v4 render correct version links and fallbacks without client JavaScript', () => {
    const latestOutput = join(temporary, 'v5-html');
    const archiveOutput = join(archive, '_gh_pages/docs');
    run('hugo', ['--destination', latestOutput]);
    run('hugo', ['--destination', archiveOutput], archive);
    run(process.execPath, ['scripts/finalize-archive.mjs'], archive);
    assert.match(
        readFileSync(join(archive, '_gh_pages/sitemap.xml'), 'utf8'),
        /https:\/\/v4\.flowbite\.com\/docs\/components\/accordion\//
    );

    const page = (output, path) =>
        readFileSync(join(output, path, 'index.html'), 'utf8');
    const menu = (html) =>
        html.match(/<div id="dropdownFlowbiteVersion"[^]*?<\/div>/)?.[0];
    const latest = page(latestOutput, 'components/accordion');
    assert.match(latest, /aria-label="Documentation version: v5\.0\.0"/);
    assert.match(
        menu(latest),
        /href="https:\/\/v4\.flowbite\.com\/docs\/components\/accordion\/"/
    );
    assert.match(
        menu(latest),
        /href="https:\/\/v3\.flowbite\.com\/docs\/components\/accordion\/"/
    );
    assert.doesNotMatch(menu(latest), />v5\.0\.0<|%!s|%25!s/);

    const sdk = page(latestOutput, 'getting-started/ui-sdk');
    assert.match(
        menu(sdk),
        /href="https:\/\/v4\.flowbite\.com\/docs\/getting-started\/introduction\/"/
    );
    assert.match(
        menu(sdk),
        /href="https:\/\/v3\.flowbite\.com\/docs\/getting-started\/introduction\/"/
    );

    const previous = page(archiveOutput, 'components/accordion');
    assert.match(previous, /aria-label="Documentation version: v4\.0\.2"/);
    assert.match(
        previous,
        /rel="canonical" href="https:\/\/flowbite\.com\/docs\/components\/accordion\/"/
    );
    assert.match(
        previous,
        /href="\/docs\/main\.css/
    );
    assert.match(previous, /src="\/docs\/flowbite\.min\.js/);
    assert.match(previous, /src="\/docs\/docs\.js/);
    assert.doesNotMatch(
        previous,
        /https:\/\/v4\.flowbite\.com\/docs\/(?:main\.css|flowbite\.min\.js|docs\.js)/
    );
    assert.match(
        menu(previous),
        /href="https:\/\/flowbite\.com\/docs\/components\/accordion\/"/
    );
    assert.doesNotMatch(menu(previous), />v4\.0\.2<|%!s|%25!s/);
    assert.doesNotMatch(previous, /Agentic preview|docs-ui-sdk\.min\.js/);
    const mcp = page(archiveOutput, 'getting-started/mcp-ui');
    assert.match(
        menu(mcp),
        /href="https:\/\/v3\.flowbite\.com\/docs\/getting-started\/introduction\/"/
    );

    let canonicalCount = 0;
    const checkCanonicals = (directory) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
            const file = join(directory, entry.name);
            if (entry.isDirectory()) checkCanonicals(file);
            else if (file.endsWith('.html')) {
                const html = readFileSync(file, 'utf8');
                for (const [, url] of html.matchAll(
                    /<link rel="canonical" href="([^"]+)"/g
                )) {
                    assert.equal(
                        new URL(url).origin,
                        'https://flowbite.com',
                        file
                    );
                    assert.ok(new URL(url).pathname.startsWith('/docs/'), file);
                    canonicalCount++;
                }
                // Alias redirects must still take readers into the v4 archive.
                for (const [, url] of html.matchAll(
                    /http-equiv="refresh" content="0; url=([^"]+)"/g
                )) {
                    assert.equal(
                        new URL(url).origin,
                        'https://v4.flowbite.com',
                        file
                    );
                }
            }
        }
    };
    checkCanonicals(join(archive, '_gh_pages'));
    assert.ok(
        canonicalCount > 100,
        'Check every archived page and root redirect'
    );
});
