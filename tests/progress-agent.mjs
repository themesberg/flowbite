import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const examples = {
    default: ['Default progress'],
    sizes: ['Small', 'Default', 'Large'],
    'label-inside': ['Progress with inside label'],
    'label-outside': ['Flowbite'],
    colors: ['Dark', 'Brand', 'Success', 'Danger', 'Warning'],
};
const state = (root) => ({
    value: root.getAttribute('value'),
    now: root.getAttribute('aria-valuenow'),
    min: root.getAttribute('aria-valuemin'),
    max: root.getAttribute('aria-valuemax'),
    text: root.getAttribute('aria-valuetext'),
    width: root.querySelector('ui-progress-indicator').style.width,
    label: root.querySelector('ui-progress-value')?.textContent,
    complete: root.hasAttribute('data-complete'),
    unknown: root.hasAttribute('data-indeterminate'),
});

for (const [name, labels] of Object.entries(examples)) {
    test(`${name}: exposes named read-only readings, follows updates, and restores after replay`, async () => {
        const view = await loadPreview('progress', name);
        try {
            const roots = [...view.document.querySelectorAll('ui-progress')];
            const entries = await view.agent.query({ kind: 'progress' });
            assert.deepEqual(
                Array.from(entries, (entry) => entry.label),
                labels
            );
            for (const entry of entries) {
                assert.deepEqual(Array.from(entry.actions), []);
                assert.equal(entry.value, 45);
                assert.equal(entry.min, 0);
                assert.equal(entry.max, 100);
            }
            const before = roots.map(state);
            const values = roots.map(() => []);
            const observer = new view.window.MutationObserver((records) => {
                for (const record of records) {
                    const index = roots.indexOf(record.target);
                    if (index >= 0)
                        values[index].push(record.target.getAttribute('value'));
                }
            });
            roots.forEach((root) =>
                observer.observe(root, {
                    attributes: true,
                    attributeFilter: ['value'],
                })
            );
            const button = view.document.createElement('button');
            view.document.body.append(button);
            button.focus();
            let events = 0;
            for (const type of ['click', 'input', 'change', 'valuechange'])
                view.document.addEventListener(type, () => events++);
            for (let replay = 0; replay < 2; replay++) {
                values.forEach((list) => list.splice(0));
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert(
                    values.every(
                        (list) =>
                            list.includes('100') && new Set(list).size >= 4
                    ),
                    JSON.stringify(values)
                );
                assert.deepEqual(roots.map(state), before);
                assert.equal(view.document.activeElement, button);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
                assert(
                    !view.document.head.textContent.includes(
                        'transition: width'
                    )
                );
            }
            assert.equal(
                events,
                0,
                'Progress readings do not dispatch interactive actions'
            );
            observer.disconnect();
            const attempted = await view.agent.act({
                steps: [
                    { ref: entries[0].ref, action: 'setValue', args: [90] },
                ],
            });
            assert(!attempted.ok);
            assert.deepEqual(roots.map(state), before);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
    test(`${name}: stopping midway restores values, labels and overlays`, async () => {
        const view = await loadPreview('progress', name);
        try {
            const roots = [...view.document.querySelectorAll('ui-progress')];
            const before = roots.map(state);
            const controller = new view.window.AbortController();
            const observer = new view.window.MutationObserver(() => {
                if (roots[0].getAttribute('value') !== '45') controller.abort();
            });
            observer.observe(roots[0], {
                attributes: true,
                attributeFilter: ['value'],
            });
            await view.window.simulateAgent(controller.signal);
            await turn();
            observer.disconnect();
            assert(controller.signal.aborted);
            assert.deepEqual(roots.map(state), before);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert(
                !view.document.head.textContent.includes('transition: width')
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

for (const name of ['label-inside', 'label-outside']) {
    test(`${name}: application values, range, percent text, completion and unknown progress stay synchronized`, async () => {
        const view = await loadPreview('progress', name);
        try {
            const root = view.document.querySelector('ui-progress');
            root.setAttribute('min', '1');
            root.setAttribute('max', '5');
            root.setAttribute('value', '3');
            await turn();
            let [entry] = await view.agent.query({ kind: 'progress' });
            assert.equal(entry.value, 3);
            assert.equal(entry.min, 1);
            assert.equal(entry.max, 5);
            assert.equal(
                root.querySelector('ui-progress-indicator').style.width,
                '50%'
            );
            assert.equal(
                root.querySelector('ui-progress-value').textContent,
                '50%'
            );
            assert.equal(root.getAttribute('aria-valuetext'), '50%');
            assert(root.hasAttribute('data-progressing'));
            const before = state(root);
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            assert.deepEqual(state(root), before);
            root.setAttribute('value', '7');
            await turn();
            assert.equal(root.getAttribute('aria-valuenow'), '5');
            assert.equal(
                root.querySelector('ui-progress-indicator').style.width,
                '100%'
            );
            assert.equal(
                root.querySelector('ui-progress-value').textContent,
                '100%'
            );
            assert(root.hasAttribute('data-complete'));
            root.removeAttribute('value');
            await turn();
            [entry] = await view.agent.query({ kind: 'progress' });
            assert.equal(entry.value, null);
            assert.equal(root.getAttribute('aria-valuenow'), null);
            assert.equal(
                root.querySelector('ui-progress-indicator').style.width,
                ''
            );
            assert.equal(
                root.querySelector('ui-progress-value').textContent,
                ''
            );
            assert(root.hasAttribute('data-indeterminate'));
            const unknown = state(root);
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            assert.deepEqual(state(root), unknown);
            root.setAttribute('value', '0');
            assert.equal(
                root.querySelector('ui-progress-indicator').style.width,
                '0%'
            );
            assert.equal(
                root.querySelector('ui-progress-value').textContent,
                '0%'
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('already completed and pre-aborted readings remain unchanged', async () => {
    const view = await loadPreview('progress', 'default');
    try {
        const root = view.document.querySelector('ui-progress');
        root.setAttribute('value', '100');
        const before = state(root);
        const values = [];
        const observer = new view.window.MutationObserver(() =>
            values.push(root.getAttribute('value'))
        );
        observer.observe(root, {
            attributes: true,
            attributeFilter: ['value'],
        });
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        await turn();
        assert(values.every((value) => value === '100'));
        assert.deepEqual(state(root), before);
        observer.disconnect();
        const controller = new view.window.AbortController();
        controller.abort();
        await view.window.simulateAgent(controller.signal);
        assert.deepEqual(state(root), before);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});
