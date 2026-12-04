import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { JSDOM } from 'jsdom';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const source = await readFile(
    new URL('../content/components/timeline.md', import.meta.url),
    'utf8'
);
const examples = [
    ...source.matchAll(
        /\{\{< example\s+([^]*?)>\}\}([^]*?)\{\{< \/example >\}\}/g
    ),
].map(([, attrs, markup]) => ({
    name: attrs.match(/agentic="timeline\/([^"]+)"/)[1],
    markup,
}));
const plain = (value) => JSON.parse(JSON.stringify(value));
const snapshot = async (view) =>
    view.agent.query({ kind: 'flowbite-timeline' });
const dates = {
    default: ['2022-02', '2022-03', '2022-04'],
    vertical: ['2025-03-13', '2025-01-09', '2024-10-14'],
    stepper: ['2025-01-09', '2025-03-14', '2025-09-26'],
    activity: [null, null, null],
    grouped: [
        '2025-01-15',
        '2025-01-15',
        '2025-01-15',
        '2025-01-15',
        '2025-01-13',
        '2025-01-13',
        '2025-01-13',
        '2025-01-13',
    ],
};

for (const { name, markup } of examples) {
    test(`${name}: reads complete events, preserves native markup, and simulates event actions`, async () => {
        const view = await loadPreview('timeline', name);
        const vanilla = new JSDOM(markup);
        try {
            const elements = (doc) =>
                [
                    ...(
                        doc.getElementById('exampleWrapper') || doc.body
                    ).querySelectorAll('*'),
                ]
                    .filter(
                        (el) =>
                            !el.localName.startsWith('flowbite-') &&
                            !el.localName.startsWith('ui-')
                    )
                    .map((el) => ({
                        tag: el.localName,
                        class: el.getAttribute('class'),
                        text: el.textContent.replace(/\s+/g, ' ').trim(),
                        href: el.getAttribute('href'),
                        src: el.getAttribute('src'),
                        path: el.getAttribute('d'),
                        type: el.getAttribute('type'),
                    }));
            assert.deepEqual(
                elements(view.document),
                elements(vanilla.window.document)
            );
            view.document
                .querySelectorAll('ol')
                .forEach((list) =>
                    assert.ok(
                        [...list.children].every(
                            (item) => item.localName === 'li'
                        )
                    )
                );
            const initial = await snapshot(view);
            assert.equal(initial.length, name === 'grouped' ? 2 : 1);
            const events = initial.flatMap((entry) => entry.value);
            assert.equal(events.length, dates[name].length);
            assert.deepEqual(
                Array.from(events, (event) => event.dateTime),
                dates[name]
            );
            assert.equal(
                new Set(events.map((event) => event.value)).size,
                events.length
            );
            assert.ok(events.every((event) => event.label && event.date));
            for (const entry of initial) {
                assert.deepEqual([...entry.actions], []);
                assert.ok(entry.label);
                assert.equal(entry.items.length, entry.value.length);
                assert.equal(
                    (
                        await view.agent.act({
                            steps: [{ ref: entry.ref, action: 'press' }],
                        })
                    ).ok,
                    false
                );
            }
            const actions = await view.agent.query({ kind: 'button' });
            assert.equal(
                actions.length,
                view.document.querySelectorAll('a,button').length
            );
            assert.equal(
                new Set(actions.map((entry) => entry.label)).size,
                actions.length
            );
            const pressed = [];
            const clicks = [];
            view.document.querySelectorAll('ui-button').forEach((button) => {
                button.addEventListener('action', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    pressed.push(
                        button.firstElementChild.getAttribute('aria-label')
                    );
                });
                button.firstElementChild.addEventListener('click', () =>
                    clicks.push(
                        button.firstElementChild.getAttribute('aria-label')
                    )
                );
            });
            await view.window.simulateAgent(
                new view.window.AbortController().signal
            );
            await turn();
            assert.equal(
                pressed.length,
                {
                    default: 1,
                    vertical: 1,
                    stepper: 3,
                    activity: 4,
                    grouped: 6,
                }[name]
            );
            assert.deepEqual(clicks, pressed);
            assert.deepEqual(
                plain((await snapshot(view)).map((entry) => entry.value)),
                plain(initial.map((entry) => entry.value))
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
            vanilla.window.close();
        }
    });
}

test('timeline snapshots retain descriptions and contextual tags without inventing timestamps', async () => {
    for (const name of ['vertical', 'activity', 'grouped']) {
        const view = await loadPreview('timeline', name);
        try {
            const entries = await snapshot(view);
            const events = entries.flatMap((entry) => entry.value);
            if (name === 'vertical') {
                assert.deepEqual([...events[0].tags], ['Latest']);
                assert.match(events[0].description, /20\+ pages/);
            } else if (name === 'activity') {
                assert.deepEqual([...events[0].tags], ['Funny Group']);
                assert.match(events[1].description, /Measurement/);
                assert.deepEqual(
                    Array.from(events, (event) => event.date),
                    ['just now', '2 hours ago', '3 hours ago']
                );
                assert.ok(events.every((event) => event.dateTime === null));
            } else {
                assert.match(entries[0].label, /January 15th, 2025/);
                assert.match(entries[1].label, /January 13th, 2025/);
                assert.deepEqual([...events[0].tags], ['Private']);
                assert.deepEqual([...events[1].tags], ['Public']);
                assert.equal(events[1].description, '');
                assert.match(events[0].description, /webinar zeroheight/);
            }
        } finally {
            view.close();
        }
    }
});

test('event text, dates, visibility, ordering, and tags stay in sync with the DOM', async () => {
    const view = await loadPreview('timeline', 'default');
    try {
        const root = view.document.querySelector('ol');
        const first = root.firstElementChild;
        const id = first.dataset.timelineItem;
        first.querySelector('[data-timeline-title]').textContent =
            'New release';
        first.querySelector('[data-timeline-description]').textContent =
            'Updated details';
        first.querySelector('time').dateTime = '2026-12-04';
        first.querySelector('time').textContent = 'December 4th, 2026';
        const tag = view.document.createElement('span');
        tag.dataset.timelineTag = '';
        tag.textContent = 'Latest';
        first.append(tag);
        root.append(first);
        await turn();
        const event = (await snapshot(view))[0].value.at(-1);
        assert.deepEqual(plain(event), {
            value: id,
            label: 'New release',
            date: 'December 4th, 2026',
            dateTime: '2026-12-04',
            description: 'Updated details',
            tags: ['Latest'],
        });
        first.hidden = true;
        await turn();
        assert.equal((await snapshot(view))[0].value.length, 2);
        first.hidden = false;
        first.classList.add('hidden');
        await turn();
        assert.equal((await snapshot(view))[0].value.length, 2);
        first.classList.remove('hidden');
        tag.setAttribute('aria-hidden', 'true');
        await turn();
        assert.deepEqual([...(await snapshot(view))[0].value.at(-1).tags], []);
    } finally {
        view.close();
    }
});

test('group date changes apply to all events in that group only', async () => {
    const view = await loadPreview('timeline', 'grouped');
    try {
        const group = view.document.querySelector('flowbite-timeline');
        const date = group.querySelector('time');
        date.dateTime = '2026-12-04';
        date.textContent = 'December 4th, 2026';
        await turn();
        const entries = await snapshot(view);
        assert.ok(
            entries[0].value.every(
                (event) =>
                    event.dateTime === '2026-12-04' &&
                    event.date === 'December 4th, 2026'
            )
        );
        assert.ok(
            entries[1].value.every((event) => event.dateTime === '2025-01-13')
        );
    } finally {
        view.close();
    }
});

test('repeated action text resolves to the intended event and uses native clicks', async () => {
    const view = await loadPreview('timeline', 'stepper');
    try {
        const buttons = [...view.document.querySelectorAll('button')];
        const clicked = [];
        buttons.forEach((button, index) =>
            button.addEventListener('click', () => clicked.push(index))
        );
        const result = await view.agent.act({
            steps: [
                {
                    ref: 'Read more about Flowbite Library v1.2.0',
                    action: 'press',
                },
            ],
        });
        assert.equal(result.ok, true, JSON.stringify(result));
        assert.deepEqual(clicked, [1]);
        buttons[0].click();
        assert.deepEqual(clicked, [1, 0]);
    } finally {
        view.close();
    }
});

test('native and SDK disabled states prevent agent actions', async () => {
    const view = await loadPreview('timeline', 'activity');
    try {
        const buttons = [...view.document.querySelectorAll('button')];
        const clicked = [];
        buttons.forEach((button) =>
            button.addEventListener('click', () => clicked.push(button))
        );
        buttons[0].disabled = true;
        const disabled = await view.agent.act({
            steps: [{ ref: 'View comment by Thomas Lean', action: 'press' }],
        });
        assert.equal(disabled.ok, false);
        buttons[1].parentElement.setAttribute('disabled', '');
        await turn();
        const reply = await view.agent.act({
            steps: [{ ref: 'Reply to Thomas Lean', action: 'press' }],
        });
        assert.equal(reply.ok, false);
        assert.deepEqual(clicked, []);
        buttons[1].parentElement.removeAttribute('disabled');
        await turn();
        const enabled = await view.agent.act({
            steps: [{ ref: 'Reply to Thomas Lean', action: 'press' }],
        });
        assert.equal(enabled.ok, true);
        assert.deepEqual(clicked, [buttons[1]]);
    } finally {
        view.close();
    }
});

test('aborting a running timeline preview clears the selection and restores focus and scroll', async () => {
    const view = await loadPreview('timeline', 'activity');
    try {
        const start = view.document.querySelector('button');
        start.focus();
        const list = view.document.querySelector('ol');
        list.scrollTop = 13;
        const controller = new view.window.AbortController();
        const pressed = [];
        view.document.querySelectorAll('ui-button').forEach((button) =>
            button.addEventListener('action', () => {
                pressed.push(button);
                controller.abort();
            })
        );
        await view.window.simulateAgent(controller.signal);
        await turn();
        assert.equal(pressed.length, 1);
        assert.equal(view.document.activeElement, start);
        assert.equal(list.scrollTop, 13);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
