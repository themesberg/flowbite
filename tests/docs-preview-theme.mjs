import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { applyPreviewTheme, themes, withThemeLogo } from '../src/docs-preview-theme.js';

test('previews and copied examples follow the selected logo and restore Modern', async () => {
    const example = new JSDOM(
        '<img data-flowbite-logo src="/docs/images/logo.svg" alt="Flowbite">' +
        '<img src="https://example.test/docs/images/logo.svg" alt="Other">'
    );
    const { document } = example.window;
    const [logo, other] = document.images;
    const markup = '<img src="https://flowbite.com/docs/images/logo.svg">';
    for (const theme of [...themes, 'modern', 'unknown']) {
        applyPreviewTheme(document, theme);
        const name = theme === 'unknown' ? 'modern' : theme;
        const file = name === 'modern' ? 'logo.svg' : `logo-${name}.svg`;
        const path = '/docs/images/' + file;
        const asset = new URL('../static/images/' + file, import.meta.url);
        assert.match(await readFile(asset, 'utf8'), /<svg\b/);
        assert.equal(document.documentElement.dataset.theme, name);
        assert.equal(logo.getAttribute('src'), path);
        assert.equal(logo.alt, 'Flowbite');
        assert.equal(withThemeLogo(markup, theme), `<img src="${path}">`);
        assert.equal(withThemeLogo(markup.replace('https://', 'https://www.'), theme), `<img src="${path}">`);
        assert.equal(withThemeLogo('"/docs/images/logo.svg"', theme), `"${path}"`);
        assert.equal(other.src, 'https://example.test/docs/images/logo.svg');
        assert.equal(withThemeLogo(other.outerHTML, theme), other.outerHTML);
    }
    example.window.close();
});
