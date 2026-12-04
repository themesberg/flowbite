import { definePrimitive, dispatch } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteTypography = definePrimitive({
    name: 'flowbite-typography',
    options: { onAction: 'callback' },
    state: () => ({ value: {} }),
    api: (context) => {
        let article;
        const text = (element) =>
            (element?.textContent || '').replace(/\s+/g, ' ').trim();
        const shown = (element) =>
            !element.closest('[hidden], [aria-hidden="true"], .hidden');
        const links = () =>
            [
                ...article.querySelectorAll(
                    'a[data-typography-link], button[data-typography-link]'
                ),
            ].map((element) => ({
                value: element.dataset.typographyLink,
                label: element.getAttribute('aria-label') || text(element),
                href: element.getAttribute('href'),
                disabled:
                    !shown(element) ||
                    element.getAttribute('aria-disabled') === 'true' ||
                    element.disabled === true,
            }));
        const sync = () =>
            context.store.set({
                value: {
                    title: text(article.querySelector('h1,h2,h3,h4,h5,h6')),
                    blocks: [
                        ...article.querySelectorAll('[data-typography-block]'),
                    ]
                        .filter(shown)
                        .map((element) => ({
                            value: element.dataset.typographyBlock,
                            type: element.localName,
                            level: /^h[1-6]$/.test(element.localName)
                                ? Number(element.localName[1])
                                : null,
                            text:
                                element.localName === 'img'
                                    ? element.alt
                                    : element.localName === 'hr'
                                    ? element.getAttribute('aria-label') ||
                                      'Section divider'
                                    : text(element),
                        })),
                    images: [...article.querySelectorAll('img')].map(
                        (element) => ({
                            src: element.getAttribute('src'),
                            alt: element.alt,
                            caption: text(
                                element
                                    .closest('figure')
                                    ?.querySelector('figcaption')
                            ),
                        })
                    ),
                    links: links(),
                },
            });
        return {
            sync,
            activate: (id) => {
                const matches = [
                    ...article.querySelectorAll('[data-typography-link]'),
                ].filter((element) => element.dataset.typographyLink === id);
                if (
                    matches.length !== 1 ||
                    !shown(matches[0]) ||
                    matches[0].getAttribute('aria-disabled') === 'true' ||
                    matches[0]?.disabled === true
                )
                    throw new Error(
                        'Choose an enabled link ID from the typography snapshot.'
                    );
                matches[0].click();
            },
            bind: (element) => {
                article = element;
                const onClick = (event) => {
                    const link = event.target.closest('[data-typography-link]');
                    if (!link || !article.contains(link)) return;
                    const item = links().find(
                        (item) => item.value === link.dataset.typographyLink
                    );
                    if (
                        item.disabled ||
                        dispatch(context, 'onAction', item, {
                            reason: 'link-press',
                            event,
                        })
                    )
                        event.preventDefault();
                };
                article.addEventListener('click', onClick);
                const observer = new MutationObserver(sync);
                observer.observe(article, {
                    subtree: true,
                    childList: true,
                    characterData: true,
                    attributes: true,
                    attributeFilter: [
                        'href',
                        'src',
                        'alt',
                        'disabled',
                        'aria-label',
                        'aria-disabled',
                        'hidden',
                        'aria-hidden',
                        'class',
                        'data-typography-block',
                        'data-typography-link',
                    ],
                });
                sync();
                return () => {
                    observer.disconnect();
                    article.removeEventListener('click', onClick);
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: { actions: ['activate'] },
});

createParts(flowbiteTypography, {
    root: {
        tag: 'flowbite-typography',
        display: 'contents',
        target: (element) => element.firstElementChild,
        api: ['activate', 'sync'],
    },
});
