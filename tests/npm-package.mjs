import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { after, test } from 'node:test';

// Run after npm run build:npm. These checks use the shipped entry points.
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const temporary = mkdtempSync(join(tmpdir(), 'flowbite-package-test-'));
after(() => rmSync(temporary, { recursive: true, force: true }));

test('CommonJS consumers can load the public API without a browser', () => {
    execFileSync(
        process.execPath,
        [
            '-e',
            `
            const assert = require('node:assert/strict');
            const flowbite = require(process.cwd());
            for (const name of [
                'Accordion', 'Dropdown', 'Datepicker', 'DatepickerEngine',
                'DateRangePicker', 'initFlowbite', 'initDatepickers'
            ]) assert.equal(typeof flowbite[name], 'function', name);
        `,
        ],
        { cwd: root, stdio: 'pipe' }
    );
});

test('npm datepickers support locales, ranges, and cleanup in a browser', () => {
    const result = spawnSync(
        process.execPath,
        [
            '-e',
            `
        const assert = require('node:assert/strict');
        const { JSDOM } = require('jsdom');
        const dom = new JSDOM('<input id="single"><div id="range"><input><input></div>', { pretendToBeVisual: true });
        for (const name of ['window', 'document', 'Element', 'HTMLElement', 'Node', 'ShadowRoot', 'DocumentFragment', 'CustomEvent', 'Event', 'EventTarget']) {
            Object.defineProperty(globalThis, name, { value: dom.window[name], configurable: true });
        }
        globalThis.getComputedStyle = dom.window.getComputedStyle.bind(dom.window);
        try {
            const flowbite = require(process.cwd());
            const { ro } = require('./lib/cjs/components/datepicker/locales');
            Object.assign(flowbite.DatepickerEngine.locales, ro);
            const single = new flowbite.Datepicker(document.getElementById('single'), { format: 'dd/mm/yyyy', language: 'ro' });
            single.setDate('15/12/2026');
            assert.equal(single.getDatepickerInstance().getDate('yyyy-mm-dd'), '2026-12-15');
            single.show();
            assert.match(single.getDatepickerInstance().pickerElement.textContent, /Decembrie/);
            single.hide();
            const range = new flowbite.Datepicker(document.getElementById('range'), { rangePicker: true });
            range.setDate(['12/15/2026', '12/20/2026']);
            assert.deepEqual(range.getDate().map(date => date.getDate()), [15, 20]);
            range.show();
            assert.equal(range.getDatepickerInstance().datepickers[0].active, true);
            range.hide();
            assert.equal(range.getDatepickerInstance().datepickers.some(picker => picker.active), false);
            single.destroyAndRemoveInstance();
            range.destroyAndRemoveInstance();
            assert.equal(document.querySelectorAll('.datepicker').length, 0);
        } finally { dom.window.close(); }
    `,
        ],
        { cwd: root, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('public TypeScript declarations work with strict library checking', () => {
    writeFileSync(
        join(temporary, 'index.ts'),
        `
        import { Datepicker, DatepickerEngine, DateRangePicker, initDatepickers, Dropdown } from ${JSON.stringify(
            root
        )};
        import { ro } from ${JSON.stringify(
            join(root, 'lib/esm/components/datepicker/locales')
        )};
        const field = document.createElement('input');
        const picker = new Datepicker(field, { format: 'dd/mm/yyyy' });
        picker.setDate('15/12/2026');
        picker.show();
        picker.hide();
        const range = new DateRangePicker(document.createElement('div'));
        range.setDates('12/15/2026', '12/20/2026');
        Object.assign(DatepickerEngine.locales, ro);
        initDatepickers(document);
        void Dropdown;
    `
    );
    writeFileSync(
        join(temporary, 'tsconfig.json'),
        JSON.stringify({
            compilerOptions: {
                strict: true,
                noEmit: true,
                target: 'ES2020',
                module: 'CommonJS',
                moduleResolution: 'node',
                lib: ['ES2020', 'DOM'],
                types: [],
                skipLibCheck: false,
            },
            include: ['index.ts'],
        })
    );
    const result = spawnSync(
        process.execPath,
        [
            join(root, 'node_modules/typescript/bin/tsc'),
            '--project',
            join(temporary, 'tsconfig.json'),
        ],
        { cwd: temporary, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stdout + result.stderr);
});

test('npm includes the library, themes, locales, and licenses without docs or private files', () => {
    const [packed] = JSON.parse(
        execFileSync(
            'npm',
            [
                'pack',
                '--dry-run',
                '--json',
                '--cache',
                join(temporary, 'npm-cache'),
            ],
            { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 }
        )
    );
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    const files = new Set(packed.files.map(({ path }) => path));
    assert.equal(packed.version, pkg.version);
    for (const path of [
        pkg.main,
        pkg.module,
        pkg.types,
        'dist/flowbite.min.js',
        'dist/flowbite.min.css',
        'dist/flowbite.turbo.min.js',
        'dist/flowbite.phoenix.min.js',
        'lib/cjs/components/datepicker/locales.js',
        'lib/esm/components/datepicker/engine/Datepicker.js',
        'src/themes/default.css',
        'plugin.js',
        'LICENSE-datepicker',
        'LICENSE.md',
    ])
        assert.ok(files.has(path), `Missing package file: ${path}`);
    for (const path of files) {
        assert.doesNotMatch(
            path,
            /^(?:assets|content|layouts|static|archives|contributor-notes|tests|scripts|build|_gh_pages)\//
        );
        assert.doesNotMatch(
            path,
            /(?:^|\/)(?:\.env(?:\.|$)|dotenv\.|\.aws\/|\.vercel\/|docs(?:-ui-sdk|-agent)?\.)/
        );
    }
    assert.equal(pkg.dependencies['flowbite-datepicker'], undefined);
    assert.equal(pkg.dependencies['@ui-sdk/web'], undefined);
    assert.equal(pkg.dependencies['@ui-sdk/core'], undefined);
});
