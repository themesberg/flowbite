import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { applyPreviewTheme } from '../src/docs-preview-theme.js';

const formPages = [
    'file-input',
    'search-input',
    'number-input',
    'phone-input',
    'select',
    'textarea',
    'timepicker',
    'checkbox',
    'radio',
    'toggle',
    'range',
    'floating-label',
];

const source = await readFile(
    new URL('../src/docs-agent-preview.js', import.meta.url),
    'utf8'
);
const flush = () => new Promise((resolve) => setImmediate(resolve));
const deferred = () => {
    let resolve;
    const promise = new Promise((done) => {
        resolve = done;
    });
    return { promise, resolve };
};

class Element extends EventTarget {
    constructor(classes = []) {
        super();
        const values = new Set(classes);
        this.classList = {
            add: (...names) => names.forEach((name) => values.add(name)),
            remove: (...names) => names.forEach((name) => values.delete(name)),
            contains: (name) => values.has(name),
            toggle: (name, enabled) =>
                enabled ? values.add(name) : values.delete(name),
            values: () => [...values],
        };
        this.attributes = {};
        this.dataset = {};
        this.style = {};
    }
    setAttribute(name, value) {
        this.attributes[name] = value;
    }
    getAttribute(name) {
        return this.attributes[name] ?? null;
    }
    removeAttribute(name) {
        delete this.attributes[name];
    }
}

// Small DOM stand-ins let the real controller run against independently delayed
// loads, fonts, image decodes, and rendering frames. These test loading races,
// not browser rendering or the component adapters themselves.
class Preview extends EventTarget {
    constructor(serialized = '{}') {
        super();
        const state = JSON.parse(serialized.replace('<!DOCTYPE html>', ''));
        this.documentElement = new Element(state.classes);
        this.documentElement.attributes = state.attributes || {};
        Object.defineProperty(this.documentElement, 'outerHTML', {
            get: () =>
                JSON.stringify({
                    attributes: this.documentElement.attributes,
                    classes: this.documentElement.classList.values(),
                    markup: this.wrapper.innerHTML,
                    component: this.wrapper.dataset.agenticComponent,
                    placeholder: Boolean(this.placeholder),
                }),
        });
        this.placeholder = state.placeholder
            ? { animations: [{ currentTime: 0 }] }
            : null;
        if (this.placeholder) {
            this.placeholder.getAnimations = () => this.placeholder.animations;
        }
        let markup = state.markup || 'vanilla';
        this.wrapper = {
            animations: [{ currentTime: 0 }],
            getAnimations() {
                return this.animations;
            },
            dataset: { agenticComponent: state.component },
            height: 100,
            querySelector: (selector) =>
                selector === '[data-form-controls-layout]'
                    ? formPages.includes(state.component)
                    : this.placeholder,
            removeAttribute() {},
            querySelectorAll: () => [],
            append: (placeholder) => {
                this.placeholder = placeholder;
            },
            getBoundingClientRect() {
                return { height: this.height };
            },
        };
        Object.defineProperty(this.wrapper, 'innerHTML', {
            get: () => markup,
            set: (value) => {
                markup = value;
                this.placeholder = null;
            },
        });
        this.body = new Element();
        this.body.append = () => undefined;
        this.body.getBoundingClientRect = () => ({ height: 180 });
        this.head = { prepend: () => undefined };
        this.fonts = { ready: Promise.resolve() };
        this.images = [];
        this.stylesheet = { sheet: {} };
    }
    getElementById() {
        return this.wrapper;
    }
    querySelector(selector) {
        if (selector === 'video') return null;
        if (selector === '#exampleWrapper') return this.wrapper;
        if (selector === '[data-preview-placeholder]') return this.placeholder;
        return this.stylesheet;
    }
    querySelectorAll() {
        return [];
    }
    createElement() {
        return new Element();
    }
}

function fixture(component = 'badge', { placeholder = false } = {}) {
    const frames = [];
    const animationFrames = [];
    const timers = new Set();
    const errors = [];
    const simulations = [];
    const stage = new Element();
    stage.append = (frame) => {
        frames.push(frame);
        frame.isConnected = true;
        frame.parentElement = stage;
    };
    class Frame extends Element {
        constructor() {
            super(['iframe-code']);
            this.srcdoc = JSON.stringify({ placeholder });
            this.contentDocument = new Preview(this.srcdoc);
            this.contentWindow = {};
        }
        cloneNode() {
            const clone = new Frame();
            clone.classList.add(...this.classList.values());
            clone.style = { ...this.style };
            clone.dataset = { ...this.dataset };
            return clone;
        }
        getBoundingClientRect() {
            return {
                width: this.classList.contains('max-w-sm')
                    ? 384
                    : this.classList.contains('max-w-lg')
                    ? 512
                    : 900,
                height: parseFloat(this.style.height),
            };
        }
        remove() {
            const index = frames.indexOf(this);
            if (index >= 0) frames.splice(index, 1);
            this.isConnected = false;
        }
        load({ fonts, images = [], css = true, runtime = true } = {}) {
            this.contentDocument = new Preview(this.srcdoc);
            this.contentDocument.fonts.ready = fonts || Promise.resolve();
            this.contentDocument.images = images;
            if (!css) this.contentDocument.stylesheet.sheet = null;
            if (runtime) {
                this.contentWindow.simulateAgent = (signal) => {
                    simulations.push({ frame: this, signal });
                    assert.equal(frames.length, 1);
                    assert.ok(this.classList.contains('iframe-code'));
                    assert.equal(this.getAttribute('aria-hidden'), null);
                    return Promise.resolve();
                };
            }
            this.dispatchEvent(new Event('load'));
        }
    }
    const original = new Frame();
    stage.append(original);
    const button = new Element();
    const loading = [];
    const darkButton = new Element();
    darkButton.dataset.toggleDark = 'light';
    const rtlButton = new Element();
    rtlButton.dataset.toggleDirection = 'ltr';
    const card = new Element();
    const select = (type) => {
        const event = new Event('docs:code-tab');
        event.detail = { type };
        card.dispatchEvent(event);
    };
    const markup = {
        innerHTML: component,
        content: {
            querySelector: (selector) =>
                selector === '[data-form-controls-layout]'
                    ? formPages.includes(component)
                    : component !== 'accordion',
        },
        dataset: {
            agenticRuntime: '/docs-ui-sdk.min.js',
            agenticComponent: component,
        },
    };
    card.querySelector = (selector) =>
        ({
            '.iframe-code': frames.find((frame) =>
                frame.classList.contains('iframe-code')
            ),
            '.toggle-agents': button,
            'template[data-agentic-markup]': markup,
            '.toggle-dark-state-example': darkButton,
            '.toggle-rtl': rtlButton,
        }[selector]);
    const context = vm.createContext({
        window: {
            document: {
                documentElement: { dataset: {} },
                getElementById: () => null,
            },
        },
        DOMParser: class {
            parseFromString(value) {
                return new Preview(value);
            }
        },
        ResizeObserver: class {
            observe() {}
            disconnect() {}
        },
        getComputedStyle: () => ({ paddingTop: '40px', paddingBottom: '40px' }),
        AbortController,
        console: { error: (...args) => errors.push(args) },
        requestAnimationFrame: (callback) => animationFrames.push(callback),
        setTimeout: (callback) => {
            timers.add(callback);
            return callback;
        },
        clearTimeout: (callback) => timers.delete(callback),
        selectCodeTab: (_, type) => select(type),
        applyPreviewTheme,
        reserveCardPanelHeight: () => undefined,
        reserveDropdownPreviewSpace: () => undefined,
        reserveFormControlsSpace: () => undefined,
        reserveNavbarPreviewSpace: () => undefined,
        reservePopoverPreviewSpace: () => undefined,
        reserveTooltipPreviewSpace: () => undefined,
        syncQRCodePreview: () => undefined,
        captureVideoState: () => ({}),
        restoreVideoState: async () => undefined,
        waitForVideo: async () => undefined,
        reserveSpeedDialPreviewSpace: () => undefined,
        reserveMegaMenuPreviewSpace: () => undefined,
        reserveGalleryPreviewSpace: () => undefined,
        captureCarouselPreview: () => ({ page: 3, playing: true, resume() {} }),
        prepareCarouselPreview: () => undefined,
    });
    vm.runInContext(
        source
            .replace(/^import[\s\S]*?;\n/gm, '')
            .replace('export function', 'function'),
        context
    );
    const controls = context.initiateAgentPreview(card, (value) => loading.push(value));
    return {
        loading,
        original,
        frames,
        button,
        card,
        controls,
        errors,
        simulations,
        timers,
        select,
        click: () => button.dispatchEvent(new Event('click')),
        tick: async () => {
            animationFrames.splice(0).forEach((callback) => callback());
            await flush();
        },
        resize: () =>
            card
                .querySelector('.iframe-code')
                .dispatchEvent(new Event('docs:resize')),
    };
}

for (const component of [
    'accordion',
    'alerts',
    'avatar',
    'badge',
    'banner',
    'buttons',
    'button-group',
    'card',
    'carousel',
    'chat-bubble',
    'clipboard',
    'datepicker',
    'device-mockups',
    'drawer',
    'dropdowns',
    'footer',
    'forms',
    'input-field',
    ...formPages,
    'gallery',
    'indicators',
    'jumbotron',
    'kbd',
    'list-group',
    'mega-menu',
    'modal',
    'navbar',
    'pagination',
    'popover',
    'progress',
    'rating',
    'sidebar',
    'skeleton',
    'speed-dial',
    'spinner',
    'stepper',
    'tables',
    'tabs',
    'timeline',
    'toast',
    'tooltips',
    'typography',
    'qr-code',
    'video',
]) {
    test(`${component}: keep the current preview visible until all assets and layout are ready`, async () => {
        const view = fixture(component);
        const fonts = deferred();
        const image = deferred();
        const height = view.original.style.height;
        view.click();
        const incoming = view.frames[1];
        assert.ok(view.original.isConnected);
        assert.equal(view.original.style.height, height);
        assert.equal(view.original.classList.contains('opacity-0'), false);
        assert.equal(incoming.getAttribute('aria-hidden'), 'true');
        assert.equal(incoming.getAttribute('inert'), '');
        assert.equal(incoming.classList.contains('iframe-code'), false);
        incoming.load({
            fonts: fonts.promise,
            images: [{ decode: () => image.promise }],
        });
        await flush();
        fonts.resolve();
        await flush();
        await view.tick();
        assert.ok(view.original.isConnected, 'image decode still pending');
        assert.deepEqual(view.loading, [true]);
        image.resolve();
        await flush();
        await view.tick();
        assert.ok(view.original.isConnected, 'layout still settling');
        assert.equal(view.simulations.length, 0);
        await view.tick();
        assert.equal(view.original.isConnected, false);
        assert.equal(view.frames[0], incoming);
        assert.equal(incoming.style.height, height);
        assert.equal(
            incoming.contentDocument.wrapper.dataset.agenticComponent,
            component
        );
        assert.equal(view.simulations.length, 1);
        assert.equal(view.timers.size, 0);
        assert.deepEqual(view.errors, []);
        view.click();
        await flush();
        assert.equal(view.frames.length, 1, 'replaying never reloads');
        assert.deepEqual(view.loading, [true, false]);
        assert.equal(view.simulations.length, 2);
    });
}

test('switching back or requesting another preview cancels a stale load', async () => {
    const view = fixture();
    const fonts = deferred();
    view.click();
    const stale = view.frames[1];
    stale.load({ fonts: fonts.promise });
    view.select('html');
    assert.equal(stale.isConnected, false);
    assert.deepEqual(view.loading, [true, false]);
    assert.equal(view.frames.length, 1);
    assert.equal(view.button.getAttribute('aria-pressed'), 'false');
    view.click();
    const incoming = view.frames[1];
    incoming.load();
    fonts.resolve();
    await flush();
    await view.tick();
    await view.tick();
    assert.equal(view.frames[0], incoming);
    assert.equal(view.simulations.length, 1);
    assert.deepEqual(view.errors, []);

    view.select('javascript');
    const vanilla = view.frames[1];
    assert.equal(
        view.frames[0],
        incoming,
        'the reverse switch also prepares first'
    );
    vanilla.load({ runtime: false });
    await flush();
    await view.tick();
    await view.tick();
    assert.equal(view.frames[0], vanilla);
    assert.equal(view.frames.length, 1);
    assert.equal(view.simulations.length, 1);
});

test('stopping a simulation while loading never starts it later', async () => {
    const view = fixture();
    view.click();
    view.click();
    view.frames[1].load();
    await flush();
    await view.tick();
    await view.tick();
    assert.equal(view.simulations.length, 0);
    assert.equal(view.frames.length, 1);
    assert.equal(view.button.getAttribute('aria-pressed'), 'false');
});

test('banner backgrounds and their animation phase survive runtime switches', async () => {
    const view = fixture('banner', { placeholder: true });
    view.original.contentDocument.placeholder.animations[0].currentTime = 750;
    view.click();
    const incoming = view.frames[1];
    incoming.load();
    assert.ok(incoming.contentDocument.placeholder);
    await flush();
    await view.tick();
    await view.tick();
    assert.equal(
        incoming.contentDocument.placeholder.animations[0].currentTime,
        750
    );
});

for (const component of ['indicators', 'skeleton', 'spinner']) {
    test(`${component}: loading and nested pulse phases survive both runtime switches`, async () => {
        const view = fixture(component);
        view.original.contentDocument.wrapper.animations = [
            { currentTime: 750 },
            { currentTime: 1250 },
        ];
        view.select('agentic');
        const incoming = view.frames[1];
        incoming.load();
        incoming.contentDocument.wrapper.animations.push({ currentTime: 0 });
        await flush();
        await view.tick();
        await view.tick();
        assert.deepEqual(
            incoming.contentDocument.wrapper.animations.map(
                (animation) => animation.currentTime
            ),
            [750, 1250]
        );
        incoming.contentDocument.wrapper.animations[0].currentTime = 950;
        incoming.contentDocument.wrapper.animations[1].currentTime = 1450;
        view.select('html');
        const vanilla = view.frames[1];
        vanilla.load({ runtime: false });
        vanilla.contentDocument.wrapper.animations.push({ currentTime: 0 });
        await flush();
        await view.tick();
        await view.tick();
        assert.deepEqual(
            vanilla.contentDocument.wrapper.animations.map(
                (animation) => animation.currentTime
            ),
            [950, 1450]
        );
    });
}

test('forms stay inside the documentation preview', () => {
    const view = fixture('banner');
    const submit = new Event('submit', { cancelable: true });
    view.original.contentDocument.dispatchEvent(submit);
    assert.equal(submit.defaultPrevented, true);
});

test('failed or timed-out assets preserve the visible preview and allow retry', async () => {
    for (const failure of ['css', 'runtime', 'timeout']) {
        const view = fixture();
        view.click();
        if (failure === 'timeout') {
            [...view.timers][0]();
        } else {
            view.frames[1].load({ [failure]: false });
        }
        await flush();
        assert.equal(view.frames.length, 1);
        assert.equal(view.frames[0], view.original);
        assert.deepEqual(view.loading, [true, false]);
        assert.equal(view.button.getAttribute('aria-pressed'), 'false');
        assert.equal(view.timers.size, 0);
        view.click();
        view.frames[1].load();
        await flush();
        await view.tick();
        await view.tick();
        assert.equal(view.simulations.length, 1);
    }
});

test('appearance and width controls update both previews without reloading', async () => {
    const view = fixture();
    view.controls.setAppearance({
        theme: 'mono',
        dark: true,
        direction: 'rtl',
    });
    view.controls.setWidth('mobile');
    view.click();
    const incoming = view.frames[1];
    const source = JSON.parse(incoming.srcdoc.replace('<!DOCTYPE html>', ''));
    assert.equal(source.attributes['data-theme'], 'mono');
    assert.equal(source.attributes.dir, 'rtl');
    assert.ok(
        source.classes.includes('dark'),
        'appearance is set before loading'
    );
    assert.ok(incoming.classList.contains('max-w-sm'));
    const fonts = deferred();
    incoming.load({ fonts: fonts.promise });
    view.controls.setAppearance({
        theme: 'playful',
        dark: false,
        direction: 'ltr',
    });
    view.controls.setWidth('tablet');
    for (const frame of view.frames) {
        const html = frame.contentDocument.documentElement;
        assert.equal(html.getAttribute('data-theme'), 'playful');
        assert.equal(html.getAttribute('dir'), 'ltr');
        assert.equal(html.classList.contains('dark'), false);
        assert.ok(frame.classList.contains('max-w-lg'));
        assert.equal(frame.classList.contains('max-w-sm'), false);
    }
    fonts.resolve();
    await flush();
    await view.tick();
    await view.tick();
    assert.equal(
        view.simulations.length,
        0,
        'toolbar interaction stops the simulation'
    );
    view.controls.setWidth('desktop');
    const event = new Event('docs:appearance');
    event.detail = { dark: true };
    view.card.dispatchEvent(event);
    assert.ok(
        incoming.contentDocument.documentElement.classList.contains('dark')
    );
    assert.equal(incoming.getBoundingClientRect().width, 900);
    assert.equal(view.frames.length, 1);
});

test('static examples retain their height during dismissal; accordions can expand and collapse', () => {
    for (const component of [
        'alerts',
        'avatar',
        'badge',
        'banner',
        'buttons',
        'button-group',
        'card',
        'carousel',
        'chat-bubble',
        'clipboard',
        'datepicker',
        'device-mockups',
        'drawer',
        'dropdowns',
        'footer',
        'forms',
        'input-field',
        ...formPages,
        'gallery',
        'indicators',
        'jumbotron',
        'kbd',
        'list-group',
        'mega-menu',
        'modal',
        'navbar',
        'pagination',
        'popover',
        'progress',
        'rating',
        'sidebar',
        'skeleton',
        'speed-dial',
        'accordion',
    ]) {
        const view = fixture(component);
        const frame = view.original;
        const initial = frame.style.height;
        frame.contentDocument.wrapper.height = 0;
        view.resize();
        assert.equal(
            frame.style.height,
            component === 'accordion' ? '80px' : initial
        );
        frame.contentDocument.wrapper.height = 200;
        view.resize();
        assert.equal(frame.style.height, '280px');
    }
});
