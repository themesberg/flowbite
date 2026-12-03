import {
    copyFileSync,
    existsSync,
    mkdirSync,
    readdirSync,
    readFileSync,
    writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const imagePattern =
    /https:\/\/flowbite\.s3\.amazonaws\.com\/([a-zA-Z0-9_./-]+\.(?:png|jpe?g|svg|webp|gif|avif))/g;

// Copy already downloaded images, so preparing or building an archive never
// needs the old S3 bucket. Keep the archived markup and styles unchanged.
export function localizeDocsImages({
    projectRoot,
    imageRoot,
    publicPath = '/docs/images/',
    includeReadme = false,
    dryRun = false,
}) {
    const files = [];
    const collect = (directory) => {
        if (!existsSync(join(projectRoot, directory))) return;
        for (const entry of readdirSync(join(projectRoot, directory), {
            withFileTypes: true,
        })) {
            const file = join(directory, entry.name);
            if (entry.isDirectory()) collect(file);
            else if (/\.(md|html|txt|css|js|json|ya?ml)$/.test(file))
                files.push(file);
        }
    };
    for (const directory of ['content', 'layouts', 'src', 'assets'])
        collect(directory);
    for (const file of [
        'llms-full.txt',
        ...(includeReadme ? ['README.md'] : []),
    ]) {
        if (existsSync(join(projectRoot, file))) files.push(file);
    }

    const images = new Set();
    const changes = [];
    let references = 0;
    for (const file of files) {
        const original = readFileSync(join(projectRoot, file), 'utf8');
        const updated = original.replace(imagePattern, (_, key) => {
            const relative = key.replace(/^docs\//, '');
            if (relative.split('/').includes('..'))
                throw new Error(`Invalid image path: ${relative}`);
            images.add(relative);
            references++;
            return file === 'README.md'
                ? `static/images/${relative}`
                : `${publicPath}${relative}`;
        });
        if (updated !== original) changes.push({ file, updated });
    }

    // Validate every source and destination before modifying any files.
    for (const image of images) {
        const source = join(imageRoot, image);
        const target = join(projectRoot, 'static/images', image);
        if (!existsSync(source))
            throw new Error(`Missing local image: ${source}`);
        if (
            existsSync(target) &&
            !readFileSync(source).equals(readFileSync(target))
        ) {
            throw new Error(`Existing image differs: ${target}`);
        }
    }
    if (!dryRun) {
        for (const image of images) {
            const target = join(projectRoot, 'static/images', image);
            mkdirSync(dirname(target), { recursive: true });
            if (resolve(imageRoot, image) !== resolve(target)) {
                copyFileSync(join(imageRoot, image), target);
            }
        }
        for (const { file, updated } of changes)
            writeFileSync(join(projectRoot, file), updated);
    }
    return {
        files: changes.map(({ file }) => file),
        images: images.size,
        references,
    };
}

if (
    process.argv[1] &&
    resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
    const [project, images, publicPath, ...options] = process.argv.slice(2);
    if (!project || !images || !publicPath) {
        throw new Error(
            'Usage: node scripts/localize-docs-images.mjs <project> <images> <public-path> [--readme] [--dry-run]'
        );
    }
    console.log(
        JSON.stringify(
            localizeDocsImages({
                projectRoot: resolve(project),
                imageRoot: resolve(images),
                publicPath,
                includeReadme: options.includes('--readme'),
                dryRun: options.includes('--dry-run'),
            }),
            null,
            2
        )
    );
}
