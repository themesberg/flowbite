import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/tooltips.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="tooltips\/([^"]+)"/)[1],
    markup,
}));
const query = (view) => view.agent.query({ kind: 'flowbite-tooltip' });
const act = async (view, open, index = 0) => {
    const entries = await query(view);
    const result = await view.agent.act({
        steps: [{ ref: entries[index].ref, action: 'setOpen', args: [open] }],
    });
    await turn();
    return result;
};

for (const { name, markup } of examples) {
    test(`${name}: preserves styles and arrows, opens before reading, and restores after replay`, async () => {
        const view = await loadPreview('tooltips', name);
        const vanilla = new JSDOM(markup);
        try {
            const native = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll('*'),
                ]
                    .filter((el) => el.localName !== 'flowbite-tooltip')
                    .map((el) => ({
                        tag:
                            el.localName === 'flowbite-tooltip-content'
                                ? 'div'
                                : el.localName,
                        class: el.className,
                        text: el.textContent.replace(/\s+/g, ' ').trim(),
                    }));
            assert.deepEqual(
                native(view.document),
                native(vanilla.window.document)
            );
            assert.equal(
                view.document.querySelector('[data-tooltip-target]'),
                null
            );
            const roots = [
                ...view.document.querySelectorAll('flowbite-tooltip'),
            ];
            const initial = await query(view);
            assert.equal(initial.length, roots.length);
            assert.equal(
                new Set(initial.map((entry) => entry.label)).size,
                roots.length
            );
            assert.ok(
                initial.every(
                    (entry) =>
                        entry.actions.includes('setOpen') &&
                        entry.value.text &&
                        !entry.open
                )
            );
            roots.forEach((root) => {
                const panel = root.querySelector('flowbite-tooltip-content');
                assert.equal(root.firstElementChild.nextElementSibling, panel);
                assert.ok(
                    root.firstElementChild
                        .getAttribute('aria-describedby')
                        .split(' ')
                        .includes(panel.id)
                );
                assert.equal(panel.getAttribute('role'), 'tooltip');
            });
            for (let replay = 0; replay < 2; replay++) {
                const events = roots.map(() => []);
                const listeners = roots.map((root, index) => {
                    const listener = (event) => {
                        assert.equal(event.detail.source, 'agent');
                        events[index].push(event.detail.value);
                    };
                    root.addEventListener('openchange', listener);
                    return () =>
                        root.removeEventListener('openchange', listener);
                });
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert.ok(
                    events.every(
                        (changes) =>
                            changes[0] === true && changes.at(-1) === false
                    )
                );
                assert.ok(roots.every((root) => !root.api.isOpen()));
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
                listeners.forEach((off) => off());
            }
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
    test(`${name}: abort during opening restores the original state`, async () => {
        const view = await loadPreview('tooltips', name);
        try {
            const controller = new view.window.AbortController();
            const root = view.document.querySelector('flowbite-tooltip');
            root.addEventListener('openchange', () => controller.abort(), {
                once: true,
            });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert.ok(controller.signal.aborted);
            assert.ok(
                [...view.document.querySelectorAll('flowbite-tooltip')].every(
                    (item) => !item.api.isOpen()
                )
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
        } finally {
            view.close();
        }
    });
}

test('hover, click, focus, Escape, and outside dismissal work without moving focus', async () => {
    const view = await loadPreview('tooltips', 'triggering');
    try {
        const [hover, click] =
            view.document.querySelectorAll('flowbite-tooltip');
        const mouse = (el, type, relatedTarget) =>
            el.dispatchEvent(
                new view.window.MouseEvent(type, {
                    bubbles: true,
                    relatedTarget,
                })
            );
        mouse(hover.firstElementChild, 'mouseenter');
        assert.ok(hover.api.isOpen());
        const panel = hover.querySelector('flowbite-tooltip-content');
        mouse(hover.firstElementChild, 'mouseleave', panel);
        assert.ok(hover.api.isOpen());
        mouse(panel, 'mouseleave', view.document.body);
        assert.equal(hover.api.isOpen(), false);
        mouse(click.firstElementChild, 'mouseenter');
        assert.equal(click.api.isOpen(), false);
        click.firstElementChild.focus();
        assert.ok(click.api.isOpen());
        click.firstElementChild.click();
        assert.ok(
            click.api.isOpen(),
            'Click after focus keeps the tooltip open'
        );
        click.firstElementChild.dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: 'Escape',
                bubbles: true,
            })
        );
        assert.equal(click.api.isOpen(), false);
        assert.equal(view.document.activeElement, click.firstElementChild);
        click.firstElementChild.click();
        view.document.body.click();
        assert.equal(click.api.isOpen(), false);
        hover.firstElementChild.focus();
        mouse(hover.firstElementChild, 'mouseleave');
        assert.ok(
            hover.api.isOpen(),
            'Focused hint stays visible when the mouse leaves'
        );
        hover.firstElementChild.blur();
        assert.equal(hover.api.isOpen(), false);
    } finally {
        view.close();
    }
});

test('openchange can cancel either state change and includes the agent source', async () => {
    const view = await loadPreview('tooltips', 'default');
    try {
        const root = view.document.querySelector('flowbite-tooltip');
        const block = (event) => {
            assert.equal(event.detail.source, 'agent');
            event.preventDefault();
        };
        root.addEventListener('openchange', block);
        await act(view, true);
        assert.equal(root.api.isOpen(), false);
        root.removeEventListener('openchange', block);
        assert.ok((await act(view, true)).ok);
        root.addEventListener('openchange', block);
        await act(view, false);
        assert.equal(root.api.isOpen(), true);
        root.removeEventListener('openchange', block);
        assert.ok((await act(view, false)).ok);
        assert.equal((await act(view, 'yes')).ok, false);
    } finally {
        view.close();
    }
});

test('disabled triggers cannot open and hide an already visible tooltip', async () => {
    const view = await loadPreview('tooltips', 'default');
    try {
        const root = view.document.querySelector('flowbite-tooltip');
        await act(view, true);
        root.firstElementChild.disabled = true;
        await turn();
        assert.equal(root.api.isOpen(), false);
        assert.equal((await query(view))[0].disabled, true);
        assert.equal((await act(view, true)).ok, false);
        root.firstElementChild.disabled = false;
        root.firstElementChild.setAttribute('aria-disabled', 'true');
        await turn();
        assert.equal((await act(view, true)).ok, false);
        root.firstElementChild.removeAttribute('aria-disabled');
        await turn();
        assert.ok((await act(view, true)).ok);
    } finally {
        view.close();
    }
});

test('updated hints, already open state, focus, and instance cleanup are preserved', async () => {
    const view = await loadPreview('tooltips', 'default');
    try {
        const root = view.document.querySelector('flowbite-tooltip');
        const panel = root.querySelector('flowbite-tooltip-content');
        panel.firstChild.textContent = 'Updated tooltip description';
        root.firstElementChild.focus();
        await turn();
        assert.equal(
            (await query(view))[0].value.text,
            'Updated tooltip description'
        );
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.equal(root.api.isOpen(), true);
        assert.equal(view.document.activeElement, root.firstElementChild);
        const id = panel.id;
        root.remove();
        await turn();
        assert.equal(
            view.window.FlowbiteInstances.getInstances('Tooltip')[id],
            undefined
        );
        assert.equal((await query(view)).filter((entry) => !entry.offPage).length, 0);
        view.document.getElementById('exampleWrapper').append(root);
        await turn();
        assert.equal((await query(view)).length, 1);
        assert.ok((await act(view, true)).ok);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
