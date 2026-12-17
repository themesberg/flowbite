import { execFileSync } from 'node:child_process';
import {
    cpSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { localizeDocsImages } from './localize-docs-images.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const destination = resolve(process.argv[2] || join(root, '..', 'flowbite-v4'));
// Last main commit before UI SDK work, the parent of b7cd2591.
const source = '232ebdb33a9e37b31b293b9988d89b862ee121e5';
if (existsSync(destination)) {
    throw new Error(
        `Destination already exists: ${destination}. Choose a new directory.`
    );
}
const archive = execFileSync('git', ['archive', '--format=tar', source], {
    cwd: root,
    maxBuffer: 256 * 1024 * 1024,
});
mkdirSync(destination, { recursive: true });
execFileSync('tar', ['-xf', '-', '-C', destination], { input: archive });
cpSync(join(root, 'archives/v4'), destination, { recursive: true });
for (const file of [
    'data/docs_versions.json',
    'layouts/_partials/docs-versions.html',
]) {
    cpSync(join(root, file), join(destination, file));
}
const read = (file) => readFileSync(join(destination, file), 'utf8');
const write = (file, value) => writeFileSync(join(destination, file), value);
const json = (file, value) =>
    write(file, `${JSON.stringify(value, null, 2)}\n`);

// Only the version menu changes in the archived navbar.
const navbar = read('layouts/_partials/navbar.html');
const menu =
    /<button id="dropdownFlowbiteVersionButton"[\s\S]*?<\/ul>\s*<\/div>/;
if (!menu.test(navbar))
    throw new Error('The v4 version menu could not be located.');
write(
    'layouts/_partials/navbar.html',
    navbar.replace(menu, '{{ partial "docs-versions" . }}')
);

const updateDocs = (directory) => {
    for (const entry of readdirSync(join(destination, directory), {
        withFileTypes: true,
    })) {
        const file = `${directory}/${entry.name}`;
        if (entry.isDirectory()) updateDocs(file);
        else if (/\.(html|md)$/.test(file)) {
            let content = read(file).replaceAll(
                'https://flowbite.com/docs/',
                'https://v4.flowbite.com/docs/'
            );
            if (directory.startsWith('layouts')) {
                content = content.replace(/\$?\.Site\.Data\b/g, 'hugo.Data');
                // Load assets from the current host, including Vercel previews.
                content = content.replace(
                    /\{\{ \.Site\.BaseURL \}\}(main\.css|flowbite\.min\.js|docs\.js)/g,
                    '{{ "$1" | relURL }}'
                );
                content = content.replaceAll(
                    '{{ partial "navbar" }}',
                    '{{ partial "navbar" . }}'
                );
                // Editing an archive example should open its frozen source.
                content = content.replaceAll(
                    'github.com/themesberg/flowbite/tree/main/',
                    `github.com/themesberg/flowbite/tree/${source}/`
                );
                // Serve the frozen archive here while identifying the main
                // documentation URL as canonical, including alias pages.
                content = content.replace(
                    '<link rel="canonical" href="{{ .Permalink }}">',
                    '<link rel="canonical" href="{{ printf "https://www.flowbite.com%s" .RelPermalink }}">'
                );
                content = content.replace(
                    '<link rel="canonical" href="{{ . }}">',
                    '<link rel="canonical" href="{{ replace . "https://v4.flowbite.com" "https://www.flowbite.com" }}">'
                );
            }
            write(file, content);
        }
    }
};
updateDocs('content');
updateDocs('layouts');
localizeDocsImages({
    projectRoot: destination,
    imageRoot: join(root, 'static/images'),
});

const pkg = JSON.parse(read('package.json'));
const lock = JSON.parse(read('package-lock.json'));
// Align the older lockfile metadata with this snapshot's v4.0.2 package.
pkg.version = lock.version = lock.packages[''].version = '4.0.2';
pkg.private = true;
pkg.dependencies['flowbite-datepicker'] = '2.0.0';
lock.packages[''].dependencies['flowbite-datepicker'] = '2.0.0';
// Already present in the release lockfile and imported by its docs runtime.
pkg.devDependencies.octokit = lock.packages[''].devDependencies.octokit;
pkg.scripts['start:hugo'] =
    'hugo server -D --port 1314 --renderToMemory --noHTTPCache --disableFastRender';
pkg.scripts.build =
    'cross-env NODE_ENV=production HUGO_ENV=production run-s build:css:archive build:webpack build:hugo build:archive:root';
pkg.scripts['build:css:archive'] = 'run-p build:css:archive:*';
for (const theme of ['main', 'minimal', 'enterprise', 'playful', 'mono']) {
    pkg.scripts[
        `build:css:archive:${theme}`
    ] = `cross-env NPM_ENV=production tailwindcss -i src/${theme}.css -o static/${theme}.css --minify`;
}
pkg.scripts['build:archive:root'] = 'node scripts/finalize-archive.mjs';
json('package.json', pkg);
json('package-lock.json', lock);
json('archive-source.json', {
    repository: 'https://github.com/themesberg/flowbite',
    version: '4.0.2',
    sourceDescription: 'Last main commit before UI SDK work',
    commit: source,
    domain: 'v4.flowbite.com',
    preparation:
        'contributor-notes/v4-archive.md in the main Flowbite repository',
});
console.log(`Prepared Flowbite v4.0.2 in ${destination}`);
console.log('Run npm ci, then npm run build in that directory.');
