import { selectCodeTab } from './docs-code-tabs';
import { applyPreviewTheme } from './docs-preview-theme';
import { reserveCardPanelHeight } from './docs-card-preview-layout';
import { reserveDropdownPreviewSpace } from './docs-dropdown-preview-layout';
import { reserveFormControlsSpace } from './docs-form-controls-layout';
import { reserveGalleryPreviewSpace } from './docs-gallery-preview-layout';
import { reserveMegaMenuPreviewSpace } from './docs-mega-menu-preview-layout';
import { reserveNavbarPreviewSpace } from './docs-navbar-preview-layout';
import {
    reservePopoverPreviewSpace,
    reserveTooltipPreviewSpace,
} from './docs-popover-preview-layout';
import { reserveSpeedDialPreviewSpace } from './docs-speed-dial-preview-layout';
import { syncQRCodePreview } from './docs-qr-code-preview';
import {
    captureVideoState,
    restoreVideoState,
    waitForVideo,
} from './docs-video-preview-state';
import {
    captureCarouselPreview,
    prepareCarouselPreview,
} from './docs-carousel-preview-state';

export function initiateAgentPreview(element, setLoading = () => {}) {
    const button = element.querySelector('.toggle-agents');
    const markup = element.querySelector('template[data-agentic-markup]');
    let iframe = element.querySelector('.iframe-code');
    if (!button || !markup || !iframe) return;
    const keepHeight =
        !['tables', 'timeline'].includes(markup.dataset.agenticComponent) &&
        Boolean(
            markup.content.querySelector(
                'flowbite-alert, flowbite-dismissible-alert, ui-avatar, flowbite-badge, flowbite-dismissible-badge, ui-button, flowbite-banner, [data-bottom-navigation], flowbite-breadcrumb, flowbite-card, ui-carousel, flowbite-chat-bubble, flowbite-clipboard, flowbite-datepicker, flowbite-device-mockup, ui-input, ui-drawer, flowbite-dropdown, flowbite-footer, flowbite-form, flowbite-gallery-image, flowbite-indicator, flowbite-jumbotron, flowbite-kbd, flowbite-list-group, flowbite-mega-menu, flowbite-modal, flowbite-navbar, ui-pagination, flowbite-popover, ui-progress, flowbite-rating, flowbite-sidebar, flowbite-skeleton, flowbite-speed-dial, flowbite-typography, flowbite-editor, flowbite-chart, flowbite-datatable'
            )
        );
    iframe.dataset.agenticPreview = 'true';
    const stage = iframe.parentElement;
    stage.classList.add('docs-agent-preview-stage');
    const appearance = {
        theme: window.document.documentElement.dataset.theme || 'modern',
        dark:
            element.querySelector('.toggle-dark-state-example')?.dataset
                .toggleDark === 'dark',
        direction:
            element.querySelector('.toggle-rtl')?.dataset.toggleDirection ||
            'ltr',
    };

    const vanillaSource = iframe.srcdoc;
    const document = new DOMParser().parseFromString(
        vanillaSource,
        'text/html'
    );
    document.querySelectorAll('script').forEach((script) => script.remove());
    const wrapper = document.getElementById('exampleWrapper');
    const placeholder = wrapper.querySelector('[data-preview-placeholder]');
    wrapper.innerHTML = markup.innerHTML;
    wrapper.dataset.agenticComponent = markup.dataset.agenticComponent;
    // These examples carry the original flex/grid/spacing classes in their
    // copied field group so they also work outside the documentation frame.
    if (
        wrapper.querySelector(
            '[data-form-controls-layout], [data-typography-layout], [data-plugin-layout]'
        )
    )
        wrapper.removeAttribute('class');
    // The standard examples open popups for browsing. Prepare the isolated
    // agentic preview closed so its first interaction demonstrates opening,
    // without showing a close/reset animation or changing the copied markup.
    wrapper
        .querySelectorAll(
            'flowbite-dropdown, flowbite-mega-menu, flowbite-popover, flowbite-tooltip, ui-menu, ui-tooltip, ui-popover, ui-dialog, ui-drawer'
        )
        .forEach((popup) => popup.removeAttribute('default-open'));
    if (placeholder) wrapper.append(placeholder);
    const layer = document.createElement('style');
    layer.textContent = '@layer ui-sdk;';
    document.head.prepend(layer);
    if (markup.dataset.pluginRuntime) {
        const plugin = document.createElement('script');
        plugin.src = markup.dataset.pluginRuntime;
        document.body.append(plugin);
    }
    const runtime = document.createElement('script');
    runtime.src = markup.dataset.agenticRuntime;
    document.body.append(runtime);
    const agenticSource =
        '<!DOCTYPE html>' + document.documentElement.outerHTML;

    let mode = 'vanilla';
    let pending;
    let ready = Promise.resolve(true);
    let simulation;
    let reservedHeight = 0;
    let reservedWidth = 0;
    let updateHeight;
    let unmount;

    const stop = () => {
        simulation?.abort();
        simulation = null;
        button.setAttribute('aria-pressed', 'false');
    };

    const applyAppearance = (preview) => {
        const html = preview?.documentElement;
        if (!html) return;
        applyPreviewTheme(preview, appearance.theme);
        html.classList.toggle('dark', appearance.dark);
        html.style.colorScheme = appearance.dark ? 'dark' : 'light';
        html.setAttribute('dir', appearance.direction);
    };

    const sizeFrame = (frame) => {
        const preview = frame.contentDocument;
        const dropdownHeight = markup.content.querySelector(
            '[data-form-controls-layout]'
        )
            ? reserveFormControlsSpace(preview)
            : ['dropdowns', 'input-field'].includes(
                  markup.dataset.agenticComponent
              )
            ? reserveDropdownPreviewSpace(preview)
            : markup.dataset.agenticComponent === 'mega-menu'
            ? reserveMegaMenuPreviewSpace(preview)
            : markup.dataset.agenticComponent === 'navbar'
            ? reserveNavbarPreviewSpace(preview)
            : markup.dataset.agenticComponent === 'popover'
            ? reservePopoverPreviewSpace(preview)
            : ['tooltips', 'qr-code'].includes(markup.dataset.agenticComponent)
            ? reserveTooltipPreviewSpace(preview)
            : markup.dataset.agenticComponent === 'speed-dial'
            ? reserveSpeedDialPreviewSpace(preview)
            : undefined;
        if (['card', 'tabs'].includes(markup.dataset.agenticComponent)) {
            reserveCardPanelHeight(preview);
        }
        if (markup.dataset.agenticComponent === 'gallery') {
            reserveGalleryPreviewSpace(preview);
        }
        if (
            markup.dataset.agenticComponent === 'tables' ||
            (markup.content.querySelector('[data-form-controls-layout]') &&
                dropdownHeight === undefined)
        ) {
            // The modal example reserves a minimum frame height. Distribute
            // that extra room equally around the table in either runtime.
            preview.body.style.paddingTop = '';
            preview.body.style.paddingBottom = '';
            const padding = getComputedStyle(preview.body);
            const top = parseFloat(padding.paddingTop);
            const bottom = parseFloat(padding.paddingBottom);
            const extra = Math.max(
                0,
                ((parseFloat(preview.body.style.height) || 0) -
                    preview
                        .getElementById('exampleWrapper')
                        .getBoundingClientRect().height -
                    top -
                    bottom) /
                    2
            );
            preview.body.style.paddingTop = `${top + extra}px`;
            preview.body.style.paddingBottom = `${bottom + extra}px`;
        }
        const bodyStyle = getComputedStyle(preview.body);
        const contentHeight =
            preview.getElementById('exampleWrapper').getBoundingClientRect()
                .height +
            parseFloat(bodyStyle.paddingTop) +
            parseFloat(bodyStyle.paddingBottom);
        // Honor examples that reserve room for absolutely positioned menus.
        let height =
            dropdownHeight ??
            Math.max(contentHeight, parseFloat(preview.body.style.height) || 0);
        const width = frame.getBoundingClientRect().width;
        if (
            dropdownHeight === undefined &&
            keepHeight &&
            Math.abs(width - reservedWidth) <= 1
        ) {
            // Reserve space while switching runtimes and restoring the preview.
            height = Math.max(reservedHeight, height);
        }
        if (frame === iframe) {
            reservedHeight = height;
            reservedWidth = width;
        }
        frame.style.height = `${Math.ceil(height)}px`;
    };

    const mount = () => {
        unmount?.();
        const frame = iframe;
        const preview = frame.contentDocument;
        applyAppearance(preview);
        if (markup.dataset.agenticComponent === 'qr-code') {
            syncQRCodePreview(
                preview,
                window.document.getElementById('qrcode')
            );
        }
        preview.documentElement.setAttribute('data-loaded', 'true');
        const preventNavigation = (event) => {
            if (event.target.closest('a')) event.preventDefault();
        };
        const preventSubmit = (event) => event.preventDefault();
        // Restore the simulation before a person's event changes the component.
        preview.addEventListener('pointerdown', stop, true);
        preview.addEventListener('keydown', stop, true);
        preview.addEventListener('click', preventNavigation);
        preview.addEventListener('submit', preventSubmit);
        updateHeight = () => {
            if (frame === iframe) sizeFrame(frame);
        };
        const resize = new ResizeObserver(updateHeight);
        resize.observe(preview.getElementById('exampleWrapper'));
        frame.contentWindow?.docsPluginReady
            ?.then(updateHeight)
            .catch(() => {});
        frame.addEventListener('docs:resize', updateHeight);
        updateHeight();
        const onResize = updateHeight;
        unmount = () => {
            resize.disconnect();
            frame.removeEventListener('docs:resize', onResize);
            preview.removeEventListener('pointerdown', stop, true);
            preview.removeEventListener('keydown', stop, true);
            preview.removeEventListener('click', preventNavigation);
            preview.removeEventListener('submit', preventSubmit);
        };
    };

    const cancelPending = () => {
        if (!pending) return;
        clearTimeout(pending.timeout);
        pending.carousel?.resume();
        pending.frame.remove();
        pending.resolve(false);
        pending = null;
        setLoading(false);
    };

    const nextFrame = () =>
        new Promise((resolve) => requestAnimationFrame(resolve));

    const changeMode = (next) => {
        if (pending?.mode === next || (!pending && mode === next)) return;
        stop();
        cancelPending();
        if (mode === next) {
            ready = Promise.resolve(true);
            return;
        }

        // Keep the current example visible until its replacement has finished
        // loading styles, custom elements, fonts, and images at the same width.
        const incoming = iframe.cloneNode(false);
        incoming.classList.remove('iframe-code', 'opacity-0');
        incoming.classList.add('docs-agent-preview-pending');
        incoming.setAttribute('aria-hidden', 'true');
        incoming.setAttribute('tabindex', '-1');
        incoming.setAttribute('inert', '');
        const request = { frame: incoming, mode: next };
        if (['carousel', 'gallery'].includes(markup.dataset.agenticComponent)) {
            request.carousel = captureCarouselPreview(iframe);
        }
        pending = request;
        setLoading(true);
        ready = new Promise((resolve) => {
            request.resolve = resolve;
        });
        // A failed asset must not leave the button waiting or blank the example.
        request.timeout = setTimeout(() => {
            if (pending === request) cancelPending();
        }, 15000);
        incoming.addEventListener(
            'load',
            async () => {
                try {
                    if (pending !== request) return;
                    const preview = incoming.contentDocument;
                    if (
                        !preview.getElementById('exampleWrapper') ||
                        !preview.querySelector('link[rel="stylesheet"]')
                            ?.sheet ||
                        (next === 'agentic' &&
                            typeof incoming.contentWindow.simulateAgent !==
                                'function')
                    ) {
                        throw new Error('The preview assets could not load.');
                    }
                    applyAppearance(preview);
                    await incoming.contentWindow.docsPluginReady;
                    await incoming.contentWindow.agenticPreviewReady;
                    if (markup.dataset.agenticComponent === 'qr-code') {
                        syncQRCodePreview(
                            preview,
                            window.document.getElementById('qrcode')
                        );
                    }
                    preview.body.getBoundingClientRect();
                    const incomingVideo =
                        markup.dataset.agenticComponent === 'video'
                            ? preview.querySelector('video')
                            : null;
                    incomingVideo?.pause();
                    await Promise.all([
                        preview.fonts.ready,
                        ...(incomingVideo ? [waitForVideo(incomingVideo)] : []),
                        ...Array.from(preview.images, (image) =>
                            image.decode().catch(() => undefined)
                        ),
                    ]);
                    // Use the parent's frames; hidden iframes may throttle theirs.
                    if (pending !== request) return;
                    if (incomingVideo) {
                        await restoreVideoState(
                            incomingVideo,
                            captureVideoState(
                                iframe.contentDocument.querySelector('video')
                            )
                        );
                        if (pending !== request) {
                            incomingVideo.pause();
                            return;
                        }
                    }
                    sizeFrame(incoming);
                    await nextFrame();
                    if (pending !== request) return;
                    sizeFrame(incoming);
                    await nextFrame();
                    if (pending !== request) return;
                    const previous = iframe;
                    // Preserve loading/spinner phases and background skeletons
                    // when replacing the iframe so they don't visibly restart.
                    const animatedRoot = [
                        'indicators',
                        'skeleton',
                        'spinner',
                        'qr-code',
                    ].includes(markup.dataset.agenticComponent)
                        ? '#exampleWrapper'
                        : '[data-preview-placeholder]';
                    const animations = previous.contentDocument
                        .querySelector(animatedRoot)
                        ?.getAnimations?.({ subtree: true });
                    incoming.contentDocument
                        .querySelector(animatedRoot)
                        ?.getAnimations?.({ subtree: true })
                        .forEach((animation, index) => {
                            const time = animations?.[index]?.currentTime;
                            if (time != null) animation.currentTime = time;
                        });
                    iframe = incoming;
                    mode = next;
                    mount();
                    incoming.classList.add('iframe-code');
                    incoming.classList.remove('docs-agent-preview-pending');
                    incoming.removeAttribute('aria-hidden');
                    incoming.removeAttribute('tabindex');
                    incoming.removeAttribute('inert');
                    previous.remove();
                    clearTimeout(request.timeout);
                    pending = null;
                    setLoading(false);
                    request.resolve(true);
                } catch (error) {
                    if (pending === request) {
                        cancelPending();
                        console.error('Agent preview failed:', error);
                    }
                }
            },
            { once: true }
        );
        const source = new DOMParser().parseFromString(
            next === 'agentic' ? agenticSource : vanillaSource,
            'text/html'
        );
        applyAppearance(source);
        prepareCarouselPreview(source, request.carousel);
        incoming.srcdoc = '<!DOCTYPE html>' + source.documentElement.outerHTML;
        stage.append(incoming);
    };

    element.addEventListener('docs:code-tab', (event) => {
        changeMode(event.detail.type === 'agentic' ? 'agentic' : 'vanilla');
    });
    mount();

    const setAppearance = (changes) => {
        stop();
        Object.assign(appearance, changes);
        applyAppearance(iframe.contentDocument);
        applyAppearance(pending?.frame.contentDocument);
        updateHeight();
    };
    const setWidth = (size) => {
        stop();
        [iframe, pending?.frame].filter(Boolean).forEach((frame) => {
            frame.classList.toggle('max-w-sm', size === 'mobile');
            frame.classList.toggle('max-w-lg', size === 'tablet');
        });
        updateHeight();
    };
    element.addEventListener('docs:appearance', (event) => {
        setAppearance(event.detail);
    });

    button.addEventListener('click', async () => {
        if (simulation) {
            stop();
            return;
        }
        selectCodeTab(element, 'agentic');
        button.title = 'Simulate agent interactions';
        const current = new AbortController();
        simulation = current;
        button.setAttribute('aria-pressed', 'true');
        try {
            const loaded = await ready;
            if (current.signal.aborted) return;
            if (!loaded) throw new Error('The agentic preview could not load.');
            await iframe.contentWindow.simulateAgent(current.signal);
        } catch (error) {
            if (!current.signal.aborted) {
                console.error('Agent simulation failed:', error);
                button.title =
                    'Unable to start the simulation. Reload the page and try again.';
            }
        } finally {
            if (simulation === current) stop();
        }
    });

    return { setAppearance, setWidth };
}
