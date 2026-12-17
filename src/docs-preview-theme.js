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

// A pasted example should use the project’s own logo, including on legacy pages.
export function withThemeLogo(text, theme) {
    return text.replace(
        /(^|["'])(?:https:\/\/(?:www\.)?flowbite\.com)?\/docs\/images\/logo\.svg(?=["']|$)/g,
        '$1' + logoPath(theme)
    );
}
