import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const names = [
    'default',
    'icons',
    'previous-next',
    'previous-next-icons',
    'table',
    'table-icons',
    'dropdown',
    'input',
    'input-button',
    'select',
    'single',
];
const state = (view) =>
    [...view.document.querySelectorAll('ui-pagination')].map((root) => ({
        page: root.page,
        count: root.api.getPageCount(),
        size: root.getAttribute('page-size'),
        fields: [...root.querySelectorAll('input,select')].map((el) => [
            el.value,
            el.validity.customError,
        ]),
        current: [...root.querySelectorAll('[aria-current="page"]')].map(
            (el) => el.textContent
        ),
        range: [
            ...root.querySelectorAll(
                '[data-range-start],[data-range-end],[data-page-label]'
            ),
        ].map((el) => el.textContent),
    }));
const act = async (view, kind, action, args = [], label) => {
    const entries = await view.agent.query({ kind });
    const entry = label
        ? entries.find((item) => item.label === label)
        : entries[0];
    assert(entry, `${kind} is exposed`);
    const result = await view.agent.act({
        steps: [{ ref: entry.ref, action, args }],
    });
    await turn();
    return result;
};

for (const name of names) {
    test(`${name}: real page changes, repeatable simulation, and restoration`, async () => {
        const view = await loadPreview('pagination', name);
        try {
            const roots = [...view.document.querySelectorAll('ui-pagination')];
            const entries = await view.agent.query({ kind: 'pagination' });
            assert.equal(entries.length, roots.length);
            assert.equal(
                new Set(entries.map((entry) => entry.label)).size,
                roots.length
            );
            assert(
                entries.every((entry) =>
                    ['setPage', 'next', 'previous', 'first', 'last'].every(
                        (action) => entry.actions.includes(action)
                    )
                )
            );
            const initial = state(view);
            const events = roots.map(() => []);
            roots.forEach((root, index) =>
                root.addEventListener('pagechange', (event) =>
                    events[index].push(event.detail.value)
                )
            );
            for (let replay = 0; replay < 2; replay++) {
                events.forEach((list) => list.splice(0));
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert(
                    events.every((list) => new Set(list).size >= 3),
                    'Several distinct pages are selected'
                );
                assert.deepEqual(state(view), initial);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });

    test(`${name}: abort inside a page event restores state after the SDK commits`, async () => {
        const view = await loadPreview('pagination', name);
        try {
            const initial = state(view);
            const controller = new view.window.AbortController();
            view.document
                .querySelector('ui-pagination')
                .addEventListener('pagechange', () => controller.abort(), {
                    once: true,
                });
            await view.window.simulateAgent(controller.signal);
            await turn();
            assert(controller.signal.aborted);
            assert.deepEqual(state(view), initial);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('page boundaries, canceled changes, current styling, and native buttons', async () => {
    const view = await loadPreview('pagination', 'default');
    try {
        const root = view.document.querySelector('ui-pagination');
        const cancel = (event) => event.preventDefault();
        root.addEventListener('pagechange', cancel);
        await act(view, 'pagination', 'setPage', [5]);
        assert.equal(root.page, 3);
        root.querySelector('ui-pagination-link[page="2"] button').click();
        assert.equal(root.page, 3);
        root.removeEventListener('pagechange', cancel);
        root.querySelector('ui-pagination-link[page="2"] button').click();
        await turn();
        assert.equal(root.page, 2);
        assert.equal(
            root.querySelector('[aria-current="page"]').textContent,
            '2'
        );
        await act(view, 'pagination', 'first');
        root.querySelector('ui-pagination-previous button').click();
        assert.equal(root.page, 1);
        assert.equal(
            root
                .querySelector('ui-pagination-previous button')
                .getAttribute('aria-disabled'),
            'true'
        );
        await act(view, 'pagination', 'last');
        await act(view, 'pagination', 'next');
        assert.equal(root.page, 5);
        assert.equal(
            root
                .querySelector('ui-pagination-next button')
                .getAttribute('aria-disabled'),
            'true'
        );
    } finally {
        view.close();
    }
});

test('table ranges track actual page and total including a partial final page', async () => {
    const view = await loadPreview('pagination', 'table');
    try {
        const root = view.document.querySelector('ui-pagination');
        root.setAttribute('total', '95');
        await act(view, 'pagination', 'last');
        assert.equal(
            root.querySelector('[data-range-start]').textContent,
            '91'
        );
        assert.equal(root.querySelector('[data-range-end]').textContent, '95');
        root.page = 5;
        await turn();
        assert.equal(root.querySelector('[data-range-start]').textContent, '41');
        assert.equal(root.querySelector('[data-range-end]').textContent, '50');
        root.setAttribute('total', '0');
        await turn();
        assert.equal(root.querySelector('[data-range-start]').textContent, '0');
        assert.equal(root.querySelector('[data-range-end]').textContent, '0');
    } finally {
        view.close();
    }
});

test('page size is shared by native selects, agent fields, and page count', async () => {
    const view = await loadPreview('pagination', 'dropdown');
    try {
        const root = view.document.querySelector('ui-pagination');
        const select = root.querySelector('select');
        assert.equal(root.api.getPageCount(), 50);
        await act(view, 'flowbite-form', 'setValue', [select.id, '25']);
        assert.equal(root.api.getPageCount(), 20);
        assert.equal(root.page, 1);
        const form = root.querySelector('flowbite-form');
        const cancel = (event) => event.preventDefault();
        form.addEventListener('valuechange', cancel);
        select.value = '100';
        select.dispatchEvent(
            new view.window.Event('change', { bubbles: true })
        );
        await turn();
        assert.equal(select.value, '25');
        assert.equal(root.getAttribute('page-size'), '25');
        form.removeEventListener('valuechange', cancel);
        select.value = '50';
        select.dispatchEvent(
            new view.window.Event('change', { bubbles: true })
        );
        await turn();
        assert.equal(root.api.getPageCount(), 10);
    } finally {
        view.close();
    }
});

for (const name of ['input', 'input-button']) {
    test(`${name}: validated page entry and distant page navigation`, async () => {
        const view = await loadPreview('pagination', name);
        try {
            const root = view.document.querySelector('ui-pagination');
            const input = root.querySelector('input');
            const go = async (value) => {
                await act(view, 'flowbite-form', 'setValue', [input.id, value]);
                if (name === 'input-button')
                    await act(view, 'flowbite-form', 'press', ['Go']);
            };
            await go('52');
            assert.equal(root.page, 52);
            if (name === 'input')
                assert.equal(
                    root.querySelector('[aria-current="page"]').textContent,
                    '52'
                );
            for (const invalid of ['0', '100', '2.5', 'not a page']) {
                await go(invalid);
                assert.equal(root.page, 52);
                assert.equal(input.validity.valid, false);
            }
            await go('8');
            assert.equal(root.page, 8);
            assert.equal(input.validity.valid, true);
            input.value = '9';
            input.dispatchEvent(
                new view.window.Event('input', { bubbles: true })
            );
            input.form.dispatchEvent(
                new view.window.Event('submit', {
                    bubbles: true,
                    cancelable: true,
                })
            );
            await turn();
            assert.equal(root.page, 9);
        } finally {
            view.close();
        }
    });
}

test('page selector follows arrows and accepts every page in its range', async () => {
    const view = await loadPreview('pagination', 'select');
    try {
        const root = view.document.querySelector('ui-pagination');
        const select = root.querySelector('select');
        await act(view, 'pagination', 'previous');
        assert.equal(select.value, '2');
        await act(view, 'flowbite-form', 'setValue', [select.id, '99']);
        assert.equal(root.page, 99);
        await act(view, 'pagination', 'previous');
        assert.equal(select.value, '98');
        root.setAttribute('page-count', '10');
        await turn();
        assert.equal(select.value, '10');
        assert.equal(select.options.length, 10);
    } finally {
        view.close();
    }
});
