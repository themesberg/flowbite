export const themes = ['modern', 'minimal', 'enterprise', 'playful', 'mono'];

const defaultLogo = '/docs/images/logo.svg';

function logoPath(theme) {
    return theme !== 'modern' && themes.includes(theme)
        ? `/docs/images/logo-${theme}.svg`
        : defaultLogo;
}

export function applyPreviewTheme(preview, theme) {
    const name = themes.includes(theme) ? theme : 'modern';
    preview.documentElement.setAttribute('data-theme', name);
    const src = logoPath(name);
    preview.querySelectorAll('img[data-flowbite-logo]').forEach((logo) => {
        if (logo.getAttribute('src') !== src) logo.setAttribute('src', src);
    });
}

// Keep the original URL prefix in portable examples. The preview itself uses
// the local SVG even when the example uses an absolute flowbite.com URL.
export function withThemeLogo(text, theme) {
    return text.replace(
        /(^|["'])(https:\/\/flowbite\.com)?\/docs\/images\/logo\.svg(?=["']|$)/g,
        '$1$2' + logoPath(theme)
    );
}
