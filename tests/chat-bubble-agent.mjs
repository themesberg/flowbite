import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { toggle } from '@ui-sdk/core/toggle';

const source = await readFile(
    new URL('../src/docs-agent-chat-bubble.js', import.meta.url),
    'utf8'
);

function fixture({
    menu = true,
    media = true,
    voice = true,
    initialOpen = true,
    initialPressed = true,
    interrupt,
    failure,
    userFocus = false,
    unavailable,
} = {}) {
    const controller = new AbortController();
    const calls = [];
    const highlights = [];
    const reads = [];
    const document = { body: {}, activeElement: null };
    class Node {
        constructor(tag, label, attrs = {}) {
            this.localName = tag;
            this.attrs = { 'aria-label': label, ...attrs };
            this.children = [];
            this.ownerDocument = document;
            this.isConnected = true;
            const properties = new Map();
            this.style = {
                getPropertyValue: (key) => properties.get(key)?.value || '',
                getPropertyPriority: (key) =>
                    properties.get(key)?.priority || '',
                setProperty: (key, value, priority = '') =>
                    properties.set(key, { value, priority }),
                removeProperty: (key) => properties.delete(key),
            };
        }
        append(...children) {
            children.forEach((child) => (child.parentElement = this));
            this.children.push(...children);
            return this;
        }
        getAttribute(name) {
            return this.attrs[name] ?? null;
        }
        matches(selector) {
            return selector.split(',').some((part) => {
                part = part.trim();
                if (part === '.group > .opacity-0' || part === '.opacity-0')
                    return this.attrs.class === 'opacity-0';
                if (part === 'ui-menu-item[value="Reply"]')
                    return (
                        this.localName === 'ui-menu-item' &&
                        this.attrs.value === 'Reply'
                    );
                return part === this.localName;
            });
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
        getClientRects() {
            return [1];
        }
        focus() {
            document.activeElement = this;
        }
        blur() {
            document.activeElement = document.body;
        }
    }
    const originalFocus = new Node('button', 'Previous control');
    const chosenFocus = new Node('button', 'User selected control');
    document.activeElement = originalFocus;
    const wrapper = new Node('div');
    const bubble = new Node(
        'flowbite-chat-bubble',
        'Message from Bonnie Green'
    );
    wrapper.append(bubble);
    const entities = [bubble];
    const popups = [];
    const popup = (tag, label, open) => {
        const node = new Node(tag, label);
        const initial = open;
        node.api = {
            isOpen: () => open,
            setOpen: (next) => {
                const changed = open !== next;
                open = next;
                if (changed && open && tag === 'ui-menu')
                    queueMicrotask(() =>
                        node.querySelector('ui-menu-item').focus()
                    );
            },
        };
        popups.push({ node, initial });
        entities.push(node);
        return node;
    };
    const overlays = [];
    if (media) {
        const imageGroup = new Node('div', '', { class: 'group' });
        const overlay = new Node('div', '', { class: 'opacity-0' });
        imageGroup.append(overlay);
        overlays.push(overlay);
        const tooltip = popup('ui-tooltip', 'Download image 1 hint', false);
        const action = new Node('ui-button').append(
            new Node('button', 'Download image 1')
        );
        tooltip.append(action);
        overlay.append(tooltip);
        bubble.append(imageGroup);
        entities.push(action);
        const gallery = new Node('ui-button').append(
            new Node('button', 'View 7 more images')
        );
        const link = new Node('ui-button').append(
            new Node('a', 'Open shared link')
        );
        bubble.append(gallery, link);
        entities.push(gallery, link);
    }
    const voiceState = toggle({ defaultPressed: initialPressed });
    if (voice) {
        const control = new Node('ui-toggle').append(
            new Node('button', 'Play voice note')
        );
        control.api = voiceState.api;
        bubble.append(control);
        entities.push(control);
    }
    if (menu) {
        const control = popup('ui-menu', 'Message actions', initialOpen);
        control.append(new Node('button', 'Message actions'));
        for (const value of ['Reply', 'Forward', 'Copy', 'Report', 'Delete'])
            control.append(new Node('ui-menu-item', value, { value }));
        bubble.append(control);
    }
    const labelOf = (node) =>
        (['ui-button', 'ui-toggle'].includes(node.localName)
            ? node.querySelector('button, a')
            : node
        ).getAttribute('aria-label');
    const componentOf = (node) => node.localName.replace(/^ui-/, '');
    let destroyed = false;
    const context = vm.createContext({
        queueMicrotask,
        setTimeout: (callback) => setTimeout(callback, 1),
        clearTimeout,
        createAgent: () => ({
            snapshot: async () =>
                entities
                    .filter((node) => {
                        const overlay = node.closest('.opacity-0');
                        return (
                            !overlay ||
                            overlay.style.getPropertyValue('opacity') === '1'
                        );
                    })
                    .map((node, index) => {
                        const component = componentOf(node);
                        reads.push(component);
                        return {
                            ref: entities.indexOf(node),
                            component,
                            label: labelOf(node),
                            disabled:
                                unavailable === 'disabled' &&
                                component === 'button',
                            pending:
                                unavailable === 'pending' &&
                                component === 'button',
                            actions: {
                                menu: ['setOpen', 'press'],
                                tooltip: ['setOpen'],
                                toggle: ['setPressed'],
                                button: ['press'],
                                'flowbite-chat-bubble': [],
                            }[component],
                        };
                    }),
            act: async ({ steps: [step] }) => {
                assert.equal(
                    controller.signal.aborted,
                    false,
                    'no actions may start after abort'
                );
                const node = entities[step.ref];
                const action = componentOf(node) + ':' + step.action;
                calls.push({
                    action,
                    label: labelOf(node),
                    args: Array.from(step.args),
                });
                if (action === interrupt) {
                    if (userFocus) chosenFocus.focus();
                    controller.abort();
                }
                // Reproduce a transport committing after the abort callback.
                await Promise.resolve();
                if (step.action === 'setOpen') node.api.setOpen(step.args[0]);
                if (step.action === 'setPressed')
                    node.api.setPressed(step.args[0]);
                if (step.action === 'press' && node.localName === 'ui-menu')
                    node.api.setOpen(false);
                if (action === failure)
                    return { ok: false, error: { message: 'Action failed' } };
                return { ok: true };
            },
        }),
        createHighlighter: () => ({
            select: (target, options) => {
                assert.ok(target);
                highlights.push({
                    tag: target.localName,
                    label: target.getAttribute('aria-label'),
                    placement: options.cursorPlacement,
                });
            },
            clear() {},
            destroy() {
                destroyed = true;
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
        reads,
        run: () =>
            context.createChatBubbleSimulation(wrapper)(controller.signal),
        async assertRestored() {
            await Promise.resolve();
            await Promise.resolve();
            popups.forEach(({ node, initial }) =>
                assert.equal(node.api.isOpen(), initial, node.localName)
            );
            assert.equal(voiceState.api.isPressed(), initialPressed);
            overlays.forEach((overlay) =>
                assert.equal(overlay.style.getPropertyValue('opacity'), '')
            );
            assert.equal(
                document.activeElement,
                userFocus ? chosenFocus : originalFocus
            );
            if (reads.length) assert.ok(destroyed);
            voiceState.destroy();
        },
    };
}

test('reads a clean text bubble without inventing actions', async () => {
    const view = fixture({ menu: false, media: false, voice: false });
    await view.run();
    assert.ok(view.reads.includes('flowbite-chat-bubble'));
    assert.deepEqual(view.calls, []);
    assert.deepEqual(view.highlights, [
        {
            tag: 'flowbite-chat-bubble',
            label: 'Message from Bonnie Green',
            placement: 'top-left',
        },
    ]);
    await view.assertRestored();
});

test('reads messages, reveals attachment controls, toggles voice playback, and chooses Reply', async () => {
    const view = fixture();
    await view.run();
    assert.equal(
        view.calls.find((call) => call.action === 'menu:setOpen')?.args[0],
        true,
        'Open the menu before interacting'
    );
    assert.ok(
        view.calls.some(
            (call) =>
                call.label === 'Download image 1' &&
                call.action === 'button:press'
        )
    );
    assert.ok(
        view.calls.some(
            (call) =>
                call.label === 'Open shared link' &&
                call.action === 'button:press'
        )
    );
    assert.deepEqual(
        view.calls
            .filter((call) => call.action === 'toggle:setPressed')
            .map((call) => call.args[0]),
        [false, true]
    );
    assert.deepEqual(
        view.calls
            .filter((call) => call.action === 'menu:press')
            .map((call) => call.args[0]),
        ['Reply']
    );
    assert.ok(
        view.highlights.some(
            (item) => item.tag === 'button' && item.placement === 'bottom-right'
        )
    );
    await view.assertRestored();
});

test('preserves menus that began closed and voice controls that began paused', async () => {
    const view = fixture({ initialOpen: false, initialPressed: false });
    await view.run();
    await view.assertRestored();
});

const actions = [
    'menu:setOpen',
    'tooltip:setOpen',
    'button:press',
    'toggle:setPressed',
    'menu:press',
];
test('stopping at every action restores mutations that commit after cancellation', async () => {
    for (const interrupt of actions) {
        const view = fixture({ interrupt });
        await view.run();
        assert.ok(view.controller.signal.aborted, interrupt);
        await view.assertRestored();
    }
});

test('a failed action restores menus, tooltips, image overlays, voice controls, and focus', async () => {
    for (const failure of actions) {
        const view = fixture({ failure });
        await assert.rejects(view.run(), /Action failed/);
        await view.assertRestored();
    }
});

test('restoring an open menu does not steal focus chosen by the user', async () => {
    const view = fixture({ interrupt: 'menu:press', userFocus: true });
    await view.run();
    await view.assertRestored();
});

test('disabled and pending attachment controls cannot be pressed', async () => {
    for (const unavailable of ['disabled', 'pending']) {
        const view = fixture({ unavailable });
        await view.run();
        assert.ok(!view.calls.some((call) => call.action === 'button:press'));
        await view.assertRestored();
    }
});

test('an already stopped preview leaves everything untouched', async () => {
    const view = fixture();
    view.controller.abort();
    await view.run();
    assert.deepEqual(view.calls, []);
    assert.deepEqual(view.highlights, []);
    await view.assertRestored();
});
