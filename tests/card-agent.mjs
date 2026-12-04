import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source = await readFile(
    new URL('../src/docs-agent-cards.js', import.meta.url),
    'utf8'
);

function fixture({
    interrupt,
    failure,
    mobile = false,
    userFocus = false,
    autofocus = false,
} = {}) {
    const controller = new AbortController();
    const calls = [];
    const highlights = [];
    const document = { body: {}, activeElement: null };
    const nodes = [];
    class Node {
        constructor(tag, label, attrs = {}) {
            this.localName = tag;
            this.attrs = { 'aria-label': label, ...attrs };
            this.children = [];
            this.ownerDocument = document;
            this.isConnected = true;
            this.parentElement = null;
            this.textContent = label;
            nodes.push(this);
        }
        append(...children) {
            children.forEach((child) => {
                child.parentElement = this;
            });
            this.children.push(...children);
            return this;
        }
        matches(selector) {
            return selector
                .split(',')
                .some(
                    (tag) =>
                        tag.trim() === this.localName ||
                        (tag.trim() === '[data-card-tab-select]' &&
                            this.localName === 'select')
                );
        }
        closest(selector) {
            return this.matches(selector)
                ? this
                : this.parentElement?.closest(selector);
        }
        querySelectorAll(selector) {
            return this.children.flatMap((child) => [
                ...(child.matches(selector) ? [child] : []),
                ...child.querySelectorAll(selector),
            ]);
        }
        querySelector(selector) {
            return this.querySelectorAll(selector)[0];
        }
        contains(node) {
            return (
                node === this ||
                this.children.some((child) => child.contains(node))
            );
        }
        getAttribute(name) {
            return this.attrs[name] ?? null;
        }
        hasAttribute(name) {
            return name in this.attrs;
        }
        getClientRects() {
            const tab = this.closest('ui-tabs-tab');
            const panel = this.closest('ui-tabs-panel');
            if (tab && mobile) return [];
            if (this.localName === 'select' && !mobile) return [];
            if (panel && panel.getAttribute('value') !== tabs.api.getValue())
                return [];
            return [{}];
        }
        getBoundingClientRect() {
            return { height: 100 };
        }
        focus() {
            document.activeElement = this;
        }
        blur() {
            document.activeElement = document.body;
        }
    }
    const previous = new Node('button', 'Previous focus');
    const other = new Node('button', 'User focus');
    document.activeElement = previous;
    const wrapper = new Node('div', 'wrapper');
    const card = new Node('flowbite-card', 'Card');
    wrapper.append(card);
    const states = [];
    const component = (tag, label, key, initial) => {
        const node = new Node(tag, label);
        let value = initial;
        const suffix =
            key === 'open' ? 'Open' : key === 'checked' ? 'Checked' : 'Value';
        node.api = {
            [key === 'open' ? 'isOpen' : 'get' + suffix]: () => value,
            ['set' + suffix]: (next) => {
                value = next;
            },
        };
        states.push({ node, initial, read: () => value });
        return node;
    };
    const email = component(
        'ui-input',
        'Email',
        'value',
        'original@example.com'
    );
    email.append(new Node('input', 'Email'));
    const password = component(
        'ui-password-input',
        'Password',
        'value',
        'original-password'
    );
    password.append(new Node('input', 'Password'));
    let passwordVisible = false;
    Object.assign(password.api, {
        isVisible: () => passwordVisible,
        setVisible: (next) => {
            passwordVisible = next;
        },
    });
    const checkbox = component('ui-checkbox', 'Remember', 'checked', true);
    const menu = component('ui-menu', 'Profile actions', 'open', true);
    menu.append(
        new Node('ui-menu-trigger', 'Trigger').append(
            new Node('button', 'Profile actions')
        ),
        new Node('ui-menu-item', 'Edit', { value: 'edit' })
    );
    if (autofocus) {
        const setOpen = menu.api.setOpen;
        menu.api.setOpen = (open) => {
            setOpen(open);
            queueMicrotask(() =>
                menu.querySelector(open ? 'ui-menu-item' : 'button').focus()
            );
        };
    }
    const makeButton = (label, disabled = false) => {
        const node = new Node(
            'ui-button',
            label,
            disabled ? { disabled: '' } : {}
        );
        return node.append(new Node('button', label));
    };
    const tabs = component('ui-tabs', 'Card tabs', 'value', 'about');
    const accordion = component('ui-accordion', 'FAQ', 'value', ['one']);
    for (const value of ['one', 'two']) {
        accordion.append(
            new Node('ui-accordion-item', value, { value }).append(
                new Node('button', value)
            )
        );
    }
    tabs.append(
        new Node('select', 'Mobile tabs'),
        new Node('ui-tabs-tab', 'About', { value: 'about' }).append(
            new Node('button', 'About')
        ),
        new Node('ui-tabs-tab', 'FAQ tab', { value: 'faq' }).append(
            new Node('button', 'FAQ tab')
        ),
        new Node('ui-tabs-panel', 'About panel', { value: 'about' }).append(
            makeButton('Learn more')
        ),
        new Node('ui-tabs-panel', 'FAQ panel', { value: 'faq' }).append(
            accordion
        )
    );
    card.append(
        email,
        password,
        checkbox,
        makeButton('Submit'),
        makeButton('Disabled', true),
        menu,
        tabs
    );
    const entries = () =>
        nodes
            .filter(
                (node) =>
                    node.api ||
                    node.localName === 'ui-button' ||
                    node.localName === 'flowbite-card'
            )
            .map((node) => ({
                node,
                ref: node.getAttribute('aria-label'),
                label: node.getAttribute('aria-label'),
                component: node.localName.replace(/^ui-/, ''),
                disabled: node.hasAttribute('disabled'),
                actions:
                    node.localName === 'flowbite-card'
                        ? []
                        : [
                              'setValue',
                              'setChecked',
                              'setOpen',
                              'press',
                              'open',
                          ],
            }));
    let destroyed = false;
    const context = vm.createContext({
        setTimeout: (callback) => setTimeout(callback, 0),
        clearTimeout,
        queueMicrotask,
        connectCardTabs: () => undefined,
        createHighlighter: () => ({
            select: (node, options) =>
                highlights.push({
                    label: node.getAttribute('aria-label'),
                    options,
                }),
            clear: () => undefined,
            destroy: () => {
                destroyed = true;
            },
        }),
        createAgent: () => ({
            snapshot: async () => entries(),
            act: async ({ steps }, { signal }) => {
                assert.equal(
                    signal.aborted,
                    false,
                    'No actions after stopping'
                );
                const step = steps[0];
                calls.push(step);
                const entry = entries().find((item) => item.ref === step.ref);
                const key = `${entry.component}:${step.action}`;
                if (interrupt === key) {
                    if (userFocus) other.focus();
                    controller.abort();
                    await new Promise((resolve) => setTimeout(resolve, 0));
                }
                if (step.action === 'press' && entry.component === 'menu')
                    entry.node.api.setOpen(false);
                else if (step.action === 'open')
                    entry.node.api.setValue([step.args[0]]);
                else entry.node.api?.[step.action]?.(...step.args);
                if (failure === key)
                    return { ok: false, error: { message: 'Action failed' } };
                return { ok: true };
            },
        }),
    });
    vm.runInContext(
        source
            .replace(/^import .*;\n/gm, '')
            .replace('export function', 'function'),
        context
    );
    return {
        controller,
        calls,
        highlights,
        run: () => context.createCardSimulation(wrapper)(controller.signal),
        assertRestored() {
            for (const state of states)
                assert.deepEqual(
                    JSON.parse(JSON.stringify(state.read())),
                    state.initial
                );
            assert.equal(passwordVisible, false);
            assert.equal(document.activeElement, userFocus ? other : previous);
            assert.equal(destroyed, true);
        },
    };
}

test('cards simulate fields, checkbox, buttons, menus, tabs and FAQ through the agent bridge', async () => {
    for (const mobile of [false, true]) {
        const preview = fixture({ mobile });
        await preview.run();
        preview.assertRestored();
        assert.equal(
            preview.calls.find((step) => step.ref === 'Profile actions')
                ?.args[0],
            true,
            'Open the menu before interacting'
        );
        const actions = preview.calls.map(
            (step) => `${step.ref}:${step.action}`
        );
        for (const action of [
            'Email:setValue',
            'Password:setValue',
            'Remember:setChecked',
            'Submit:press',
            'Profile actions:setOpen',
            'Profile actions:press',
            'Card tabs:setValue',
            'Learn more:press',
            'FAQ:open',
        ]) {
            assert.ok(actions.includes(action), action);
        }
        assert.ok(!actions.includes('Disabled:press'));
        assert.equal(preview.highlights[0].options.cursorPlacement, 'top-left');
        if (mobile)
            assert.ok(
                preview.highlights.some((item) => item.label === 'Mobile tabs')
            );
    }
});

const actions = [
    'input:setValue',
    'password-input:setValue',
    'checkbox:setChecked',
    'button:press',
    'menu:setOpen',
    'menu:press',
    'tabs:setValue',
    'accordion:open',
];

test('stopping at every action restores even mutations that finish after cancellation', async () => {
    for (const interrupt of actions) {
        const preview = fixture({ interrupt });
        await preview.run();
        assert.equal(preview.controller.signal.aborted, true, interrupt);
        preview.assertRestored();
    }
});

test('failed actions restore all fields, popups, panels, and focus', async () => {
    for (const failure of actions) {
        const preview = fixture({ failure });
        await assert.rejects(preview.run(), /Action failed/);
        preview.assertRestored();
    }
});

test('stopping does not move focus away from a user-selected control', async () => {
    const preview = fixture({ interrupt: 'tabs:setValue', userFocus: true });
    await preview.run();
    preview.assertRestored();
});

test('a stopped sequence performs no actions', async () => {
    const preview = fixture();
    preview.controller.abort();
    await preview.run();
    assert.deepEqual(preview.calls, []);
    assert.deepEqual(preview.highlights, []);
    preview.assertRestored();
});

test('menu autofocus during restoration does not steal focus', async () => {
    for (const userFocus of [false, true]) {
        const preview = fixture({
            autofocus: true,
            interrupt: 'tabs:setValue',
            userFocus,
        });
        await preview.run();
        await Promise.resolve();
        preview.assertRestored();
    }
});
