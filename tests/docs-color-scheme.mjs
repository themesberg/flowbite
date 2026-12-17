import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(
    new URL('../assets/js/color-scheme.js', import.meta.url),
    'utf8'
);
const boot = (window) => {
    vm.runInNewContext(source, { window });
    return window.FlowbiteColorScheme;
};

function fixture({ stored, dark = false, blocked = false } = {}) {
    const win = new EventTarget();
    const media = new EventTarget();
    media.matches = dark;
    const classes = new Set(['group/root']);
    const attributes = new Map();
    const root = {
        classList: {
            toggle(name, enabled) {
                enabled ? classes.add(name) : classes.delete(name);
            },
            contains: (name) => classes.has(name),
        },
        style: {},
        setAttribute: (name, value) => attributes.set(name, value),
        getAttribute: (name) => attributes.get(name),
    };
    let value = stored ?? null;
    let writes = 0;
    Object.assign(win, {
        document: { documentElement: root },
        matchMedia: () => media,
        localStorage: {
            getItem() {
                if (blocked) throw new Error('Storage unavailable');
                return value;
            },
            setItem(key, next) {
                if (blocked) throw new Error('Storage unavailable');
                writes++;
                value = next;
            },
        },
    });
    const scheme = boot(win);
    return {
        win,
        root,
        scheme,
        get stored() {
            return value;
        },
        get writes() {
            return writes;
        },
        system(next) {
            media.matches = next;
            media.dispatchEvent(new Event('change'));
        },
        storage(next, key = 'color-theme') {
            value = next;
            const event = new Event('storage');
            Object.defineProperty(event, 'key', { value: key });
            win.dispatchEvent(event);
        },
        check(preference, resolvedTheme) {
            assert.equal(scheme.getState().preference, preference);
            assert.equal(scheme.getState().resolvedTheme, resolvedTheme);
            assert.equal(
                root.classList.contains('dark'),
                resolvedTheme === 'dark'
            );
            assert.equal(
                root.classList.contains('light'),
                resolvedTheme === 'light'
            );
            assert.equal(root.style.colorScheme, resolvedTheme);
            assert.equal(root.getAttribute('data-color-scheme'), preference);
            assert.ok(root.classList.contains('group/root'));
        },
    };
}

test('new visitors follow the system before paint, without saving a fixed color', () => {
    for (const dark of [false, true]) {
        for (const stored of [null, 'system', 'invalid']) {
            const f = fixture({ dark, stored });
            f.check('system', dark ? 'dark' : 'light');
            assert.equal(f.writes, 0);
            f.system(!dark);
            f.check('system', dark ? 'light' : 'dark');
            assert.equal(f.writes, 0);
        }
    }
});

test('existing light and dark preferences survive system changes and page reloads', () => {
    for (const stored of ['light', 'dark']) {
        const f = fixture({ stored, dark: stored === 'light' });
        f.check(stored, stored);
        f.system(true);
        f.system(false);
        f.check(stored, stored);
        assert.equal(f.writes, 0);
    }
});

test('manual choices persist and choosing System resumes live system updates', () => {
    const f = fixture({ dark: true });
    f.scheme.setPreference('light');
    f.system(false);
    f.system(true);
    f.check('light', 'light');
    assert.equal(f.stored, 'light');
    f.scheme.setPreference('dark');
    f.system(false);
    f.check('dark', 'dark');
    assert.equal(f.stored, 'dark');
    f.scheme.setPreference('system');
    f.check('system', 'light');
    assert.equal(f.stored, 'system');
    f.system(true);
    f.check('system', 'dark');
    const reload = fixture({ stored: f.stored, dark: true });
    reload.check('system', 'dark');
    assert.equal(f.writes, 3);
});

test('another tab, cleared storage, and restoring a cached page update the mode', () => {
    const f = fixture({ dark: true });
    f.storage('light');
    f.check('light', 'light');
    f.storage('dark');
    f.check('dark', 'dark');
    f.storage('system');
    f.system(false);
    f.check('system', 'light');
    f.storage('dark', 'unrelated-key');
    f.check('system', 'light');
    f.win.dispatchEvent(new Event('pageshow'));
    f.check('dark', 'dark');
    f.storage(null, null);
    f.check('system', 'light');
    assert.equal(f.writes, 0);
});

test('blocked storage does not prevent system mode or manual choices', () => {
    const f = fixture({ blocked: true, dark: true });
    f.check('system', 'dark');
    f.scheme.setPreference('light');
    f.check('light', 'light');
    f.win.dispatchEvent(new Event('pageshow'));
    f.check('light', 'light');
    f.scheme.setPreference('system');
    f.system(false);
    f.check('system', 'light');
});

test('initialization is idempotent and subscribers only receive state changes', () => {
    const f = fixture();
    assert.equal(boot(f.win), f.scheme);
    const initial = f.scheme.getState();
    let changes = 0;
    const unsubscribe = f.scheme.subscribe(() => changes++);
    f.system(false);
    assert.equal(f.scheme.getState(), initial);
    f.scheme.setPreference('light');
    assert.equal(changes, 1);
    f.scheme.setPreference('light');
    assert.equal(changes, 1);
    f.scheme.setPreference('system');
    f.system(true);
    assert.equal(changes, 3);
    unsubscribe();
    f.system(false);
    assert.equal(changes, 3);
});

function menuFixture() {
    const f = fixture({ dark: true });
    const doc = new EventTarget();
    class Element extends EventTarget {
        constructor(attributes = {}) {
            super();
            this.attributes = new Map(Object.entries(attributes));
            this.dataset = {};
            const classes = new Set(['hidden']);
            this.classList = {
                add: (value) => classes.add(value),
                remove: (value) => classes.delete(value),
                contains: (value) => classes.has(value),
                toggle: (value, enabled) =>
                    enabled ? classes.add(value) : classes.delete(value),
            };
        }
        setAttribute(name, value) {
            this.attributes.set(name, value);
        }
        getAttribute(name) {
            return this.attributes.get(name);
        }
        focus() {
            doc.activeElement = this;
        }
        contains(element) {
            return element === this || this.children?.includes(element);
        }
    }
    const trigger = new Element({ 'aria-expanded': 'false' });
    const menu = new Element();
    const options = ['light', 'dark', 'system'].map((value) => {
        const option = new Element();
        option.dataset.colorSchemeOption = value;
        const check = new Element();
        option.querySelector = () => check;
        return option;
    });
    menu.children = options;
    menu.querySelectorAll = () => options;
    doc.getElementById = (id) =>
        id === 'color-scheme-toggle' ? trigger : menu;
    const menuSource = readFileSync(
        new URL('../src/docs-color-scheme.js', import.meta.url),
        'utf8'
    );
    vm.runInNewContext(
        menuSource.replace('export function', 'function') +
            '\ninitiateColorSchemeMenu();',
        {
            document: doc,
            window: f.win,
        }
    );
    const key = (element, value) => {
        const event = new Event('keydown', { cancelable: true });
        Object.defineProperty(event, 'key', { value });
        element.dispatchEvent(event);
    };
    return { ...f, doc, trigger, menu, options, key };
}

test('the menu opens at the chosen mode and supports arrows, Home, End, selection, and Escape', () => {
    const f = menuFixture();
    const { doc, trigger, menu, options, key } = f;
    assert.equal(trigger.getAttribute('aria-label'), 'Color mode: System');
    trigger.dispatchEvent(new Event('click'));
    assert.equal(trigger.getAttribute('aria-expanded'), 'true');
    assert.equal(menu.classList.contains('hidden'), false);
    assert.equal(doc.activeElement, options[2]);
    key(menu, 'ArrowDown');
    assert.equal(doc.activeElement, options[0]);
    key(menu, 'ArrowUp');
    assert.equal(doc.activeElement, options[2]);
    key(menu, 'Home');
    assert.equal(doc.activeElement, options[0]);
    options[0].dispatchEvent(new Event('click'));
    f.check('light', 'light');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(doc.activeElement, trigger);
    assert.equal(options[0].getAttribute('aria-checked'), 'true');
    assert.equal(trigger.getAttribute('aria-label'), 'Color mode: Light');
    key(trigger, 'ArrowUp');
    assert.equal(doc.activeElement, options[2]);
    key(menu, 'Home');
    key(menu, 'End');
    assert.equal(doc.activeElement, options[2]);
    key(doc, 'Escape');
    assert.equal(trigger.getAttribute('aria-expanded'), 'false');
    assert.equal(doc.activeElement, trigger);
});

test('the menu reflects other-tab preferences and dismisses on outside click or focus', () => {
    const f = menuFixture();
    f.storage('dark');
    assert.equal(f.options[1].getAttribute('aria-checked'), 'true');
    assert.equal(f.trigger.getAttribute('aria-label'), 'Color mode: Dark');
    for (const type of ['pointerdown', 'focusin']) {
        f.trigger.dispatchEvent(new Event('click'));
        assert.equal(f.doc.activeElement, f.options[1]);
        f.doc.dispatchEvent(new Event(type));
        assert.equal(f.trigger.getAttribute('aria-expanded'), 'false');
        assert.equal(f.menu.classList.contains('hidden'), true);
    }
});

test('global color changes update vanilla and agentic previews without reloads or opacity changes', () => {
    const docs = readFileSync(
        new URL('../src/docs.js', import.meta.url),
        'utf8'
    );
    const start = docs.indexOf('const updateiFrameCodeElsDarkMode =');
    const end = docs.indexOf('\n/**', start);
    const appearance = [];
    const updates = [];
    const cssUpdates = [];
    const vanilla = {
        dataset: {},
        contentWindow: {
            location: {
                reload() {
                    throw new Error('Preview reloaded');
                },
            },
        },
    };
    const agentic = {
        dataset: { agenticPreview: 'true' },
        closest: () => ({
            dispatchEvent: (event) => appearance.push(event.detail),
        }),
    };
    class DetailEvent extends Event {
        constructor(type, options) {
            super(type);
            this.detail = options.detail;
        }
    }
    vm.runInNewContext(
        docs.slice(start, end) + "\nupdateiFrameCodeElsDarkMode('dark');",
        {
            document: {
                documentElement: { dataset: { theme: 'minimal' } },
                querySelectorAll: () => [vanilla, agentic],
            },
            updateiFrameDarkMode: (iframe, theme) =>
                updates.push([iframe, theme]),
            updateiFrameTheme: (iframe, theme) =>
                cssUpdates.push([iframe, theme]),
            CustomEvent: DetailEvent,
        }
    );
    assert.deepEqual(updates, [[vanilla, 'dark']]);
    assert.deepEqual(cssUpdates, [[vanilla, 'minimal']]);
    assert.equal(appearance[0].dark, true);
    assert.equal(appearance[0].theme, 'minimal');
});
