import { readFile } from 'node:fs/promises';
import { JSDOM, VirtualConsole } from 'jsdom';

const read = (file) =>
    readFile(new URL(`../../${file}`, import.meta.url), 'utf8');
const bundle = await read('static/docs-ui-sdk.min.js');
export const turn = () => new Promise((resolve) => setTimeout(resolve, 10));

// Run the real SDK, adapters, and simulations. jsdom supplies DOM/events;
// geometry stand-ins are only for visibility checks, not layout assertions.
export async function loadPreview(component, name) {
    const errors = [];
    const console = new VirtualConsole();
    console.on('jsdomError', (error) => errors.push(error.message));
    const markup = await read(`assets/agentic/${component}/${name}.html`);
    const dom = new JSDOM(
        `<div id="exampleWrapper" data-agentic-component="${component}">${markup}</div>`,
        {
            runScripts: 'outside-only',
            pretendToBeVisual: true,
            url: `http://localhost/docs/components/${component}/`,
            virtualConsole: console,
        }
    );
    const { window } = dom;
    const { document } = window;
    document
        .querySelectorAll('ui-drawer, ui-menu, flowbite-dropdown, flowbite-mega-menu')
        .forEach((el) => el.removeAttribute('default-open'));
    const script = document.createElement('script');
    script.src = 'http://localhost/docs/runtime.js';
    Object.defineProperty(document, 'currentScript', {
        value: script,
        configurable: true,
    });
    window.matchMedia = () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
    });
    window.ResizeObserver = class {
        observe() {}
        disconnect() {}
    };
    window.scrollTo = () => {};
    window.performance.getEntriesByType = () => [];
    window.HTMLElement.prototype.getAnimations = () => [];
    const visible = (el) =>
        !el.closest('[hidden],.hidden') && el.style.display !== 'none';
    window.HTMLElement.prototype.getBoundingClientRect = function () {
        return new window.DOMRect(50, 50, 240, 40);
    };
    window.HTMLElement.prototype.getClientRects = function () {
        return visible(this) ? [this.getBoundingClientRect()] : [];
    };
    Object.defineProperty(window.HTMLElement.prototype, 'offsetParent', {
        configurable: true,
        get() {
            return visible(this) ? this.parentElement : null;
        },
    });
    const timeout = window.setTimeout.bind(window);
    window.setTimeout = (fn, delay, ...args) =>
        timeout(fn, Math.min(delay || 0, 5), ...args);
    document.addEventListener('click', (event) => {
        if (event.target.closest('a')) event.preventDefault();
    });
    document.addEventListener('submit', (event) => event.preventDefault());
    window.eval(bundle);
    await turn();
    const agent = window.FlowbiteUISDK.createAgent();
    await agent.snapshot();
    return { window, document, agent, errors, close: () => window.close() };
}
