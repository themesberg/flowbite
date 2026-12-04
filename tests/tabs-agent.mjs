import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/tabs.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="tabs\/([^"]+)"/)[1],
    markup,
}));
const snapshot = async (view) => (await view.agent.query({ kind: 'tabs' }))[0];
const act = async (view, value) => {
    const tabs = await snapshot(view);
    return view.agent.act({
        steps: [{ ref: tabs.ref, action: 'setValue', args: [value] }],
    });
};
const root = (view) => view.document.querySelector('ui-tabs');
const control = (view, value) =>
    view.document.querySelector(`ui-tabs-tab[value="${value}"] > :first-child`);
const panelText = async (view) =>
    (await view.agent.query({ kind: 'flowbite-tab-content' }))
        .filter((entry) => !entry.offPage)
        .map((entry) => entry.value);

for (const { name, markup } of examples) {
    test(`${name}: preserves the controls and simulates real selection before restoring`, async () => {
        const view = await loadPreview('tabs', name);
        const vanilla = new JSDOM(markup);
        try {
            const controls = [...view.document.querySelectorAll('ui-tabs-tab')];
            const originals = [
                ...vanilla.window.document.querySelectorAll(
                    'ul > li > a, ul > li > button'
                ),
            ];
            assert.equal(controls.length, originals.length);
            for (const [index, part] of controls.entries()) {
                const target = part.firstElementChild;
                assert.equal(
                    target.tagName,
                    name === 'vertical' ? 'BUTTON' : originals[index].tagName
                );
                assert.equal(
                    target.textContent.replace(/\s+/g, ' ').trim(),
                    originals[index].textContent.replace(/\s+/g, ' ').trim()
                );
                assert.equal(
                    target.querySelectorAll('svg').length,
                    originals[index].querySelectorAll('svg').length
                );
            }
            const initial = await snapshot(view);
            assert.deepEqual([...initial.actions], ['setValue']);
            assert.equal(initial.items.length, controls.length);
            const events = [];
            root(view).addEventListener('valuechange', (event) =>
                events.push(event.detail)
            );
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal((await snapshot(view)).value, initial.value);
            assert.equal(
                control(view, initial.value).getAttribute('aria-selected'),
                'true'
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.equal(
                new Set(
                    events
                        .filter((event) => event.source === 'agent')
                        .map((event) => event.value)
                ).size,
                3
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('agent selection exposes the active panel and keeps hidden content out of the snapshot', async () => {
    const view = await loadPreview('tabs', 'interactive');
    try {
        assert.equal((await panelText(view)).length, 1);
        assert.match(
            (await panelText(view))[0],
            /Profile tab's associated content/
        );
        assert.equal((await act(view, 'Dashboard')).ok, true);
        await turn();
        assert.equal(root(view).value, 'dashboard');
        const text = await panelText(view);
        assert.equal(text.length, 1);
        assert.match(text[0], /Dashboard tab's associated content/);
        const button = control(view, 'dashboard');
        const panel = view.document.querySelector(
            'ui-tabs-panel[value="dashboard"]'
        );
        assert.equal(button.getAttribute('aria-controls'), panel.id);
        assert.equal(panel.getAttribute('aria-labelledby'), button.id);
        assert.ok(button.classList.contains('text-fg-brand'));
        assert.ok(
            !control(view, 'profile').classList.contains('text-fg-brand')
        );
        view.document.querySelector(
            'ui-tabs-panel[value="dashboard"] p'
        ).textContent = 'Updated dashboard content';
        await turn();
        assert.deepEqual(
            [...(await panelText(view))],
            ['Updated dashboard content']
        );
    } finally {
        view.close();
    }
});

test('disabled tabs reject agent, pointer, and keyboard activation', async () => {
    const view = await loadPreview('tabs', 'default');
    try {
        const result = await act(view, 'Disabled');
        assert.equal(result.ok, false);
        assert.equal(root(view).value, 'profile');
        control(view, 'disabled').click();
        assert.equal(root(view).value, 'profile');
        control(view, 'disabled').dispatchEvent(
            new view.window.KeyboardEvent('keydown', {
                key: ' ',
                bubbles: true,
                cancelable: true,
            })
        );
        assert.equal(root(view).value, 'profile');
    } finally {
        view.close();
    }
});

test('cancelled changes preserve selection, styles, panels, and navigation', async () => {
    for (const name of ['default', 'interactive', 'full-width']) {
        const view = await loadPreview('tabs', name);
        try {
            const events = [],
                clicks = [];
            root(view).addEventListener('valuechange', (event) => {
                events.push(event.detail);
                event.preventDefault();
            });
            root(view).addEventListener('click', (event) =>
                clicks.push(event.target)
            );
            await act(view, 'dashboard');
            await turn();
            assert.equal(root(view).value, 'profile');
            assert.equal(
                control(view, 'profile').getAttribute('aria-selected'),
                'true'
            );
            assert.equal(clicks.length, 0);
            assert.equal(events[0].source, 'agent');
            const select = view.document.querySelector('[data-tab-select]');
            if (select) {
                select.value = 'settings';
                select.dispatchEvent(
                    new view.window.Event('change', { bubbles: true })
                );
                assert.equal(select.value, 'profile');
                assert.equal(clicks.length, 0);
            }
        } finally {
            view.close();
        }
    }
});

test('mobile selector and desktop navigation share selection and native route clicks', async () => {
    const view = await loadPreview('tabs', 'full-width-icons');
    try {
        const clicked = [];
        root(view).addEventListener('click', (event) => {
            if (event.target.closest('a'))
                clicked.push(event.target.closest('a').textContent.trim());
        });
        const select = view.document.querySelector('[data-tab-select]');
        select.value = 'invoice';
        select.dispatchEvent(
            new view.window.Event('change', { bubbles: true })
        );
        await turn();
        assert.equal(root(view).value, 'invoice');
        assert.deepEqual(clicked, ['Invoice']);
        assert.equal((await act(view, 'Dashboard')).ok, true);
        await turn();
        assert.equal(select.value, 'dashboard');
        assert.deepEqual(clicked, ['Invoice', 'Dashboard']);
        assert.equal(
            control(view, 'dashboard').getAttribute('aria-current'),
            'page'
        );
        control(view, 'settings').click();
        await turn();
        assert.equal(select.value, 'settings');
        root(view).value = 'profile';
        await turn();
        assert.equal(select.value, 'profile');
        assert.equal(
            control(view, 'profile').getAttribute('aria-current'),
            'page'
        );
    } finally {
        view.close();
    }
});

test('keyboard navigation selects panels, respects orientation and supports RTL', async () => {
    for (const [name, dir, key] of [
        ['interactive', 'ltr', 'ArrowRight'],
        ['interactive', 'rtl', 'ArrowLeft'],
        ['vertical', 'ltr', 'ArrowDown'],
    ]) {
        const view = await loadPreview('tabs', name);
        try {
            view.document.documentElement.dir = dir;
            // jsdom does not compute inherited direction; the browser suite uses real CSS.
            view.document.querySelector('ui-tabs-list').style.direction = dir;
            const start = control(view, 'profile');
            start.focus();
            start.dispatchEvent(
                new view.window.KeyboardEvent('keydown', {
                    key,
                    bubbles: true,
                    cancelable: true,
                })
            );
            await turn();
            assert.equal(root(view).value, 'dashboard', `${name} ${dir}`);
            assert.equal(
                view.document.activeElement,
                control(view, 'dashboard')
            );
            const panels = [
                ...view.document.querySelectorAll('ui-tabs-panel'),
            ].filter((panel) => !panel.hidden);
            assert.equal(panels.length, 1);
            assert.equal(panels[0].getAttribute('value'), 'dashboard');
        } finally {
            view.close();
        }
    }
});

test('custom active colors update for native and programmatic selection', async () => {
    const view = await loadPreview('tabs', 'active-style');
    try {
        control(view, 'settings').click();
        await turn();
        assert.ok(control(view, 'settings').classList.contains('text-purple'));
        assert.ok(!control(view, 'profile').classList.contains('text-purple'));
        root(view).setAttribute('value', 'dashboard');
        await turn();
        assert.ok(control(view, 'dashboard').classList.contains('text-purple'));
        assert.ok(!control(view, 'settings').classList.contains('text-purple'));
    } finally {
        view.close();
    }
});

test('stopping after an agent change restores the prior selection, focus, and scroll', async () => {
    for (const name of ['icons', 'interactive', 'vertical', 'full-width']) {
        const view = await loadPreview('tabs', name);
        try {
            root(view).api.setValue('settings');
            await turn();
            control(view, 'settings').focus();
            const list = view.document.querySelector('ul');
            list.scrollLeft = 10;
            const controller = new view.window.AbortController();
            root(view).addEventListener('valuechange', (event) => {
                if (event.detail.source === 'agent')
                    queueMicrotask(() => controller.abort());
            });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert.ok(controller.signal.aborted);
            assert.equal(root(view).value, 'settings');
            assert.equal(
                view.document.activeElement,
                control(view, 'settings')
            );
            assert.equal(list.scrollLeft, 10);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
        } finally {
            view.close();
        }
    }
});
