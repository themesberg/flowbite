import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const text = (element) => element.textContent.replace(/\s+/g, ' ').trim();
const readings = (view) => view.agent.query({ kind: 'flowbite-rating' });
const examples = {
    default: { scores: [4], max: 5, reviews: null, controls: [], presses: [] },
    text: { scores: [4.95], max: 5, reviews: null, controls: [], presses: [] },
    count: {
        scores: [4.95],
        max: 5,
        reviews: 73,
        controls: ['73 reviews'],
        presses: ['73 reviews'],
    },
    sizes: {
        scores: [4, 4, 4],
        max: 5,
        reviews: null,
        controls: [],
        presses: [],
    },
    advanced: {
        scores: [4.95],
        max: 5,
        reviews: 1745,
        controls: ['5 star', '4 star', '3 star', '2 star', '1 star'],
        presses: ['5 star', '4 star', '3 star', '2 star', '1 star'],
    },
    score: {
        scores: [8.7],
        max: 10,
        reviews: 376,
        controls: ['Read all reviews'],
        presses: ['Read all reviews'],
    },
    comment: {
        scores: [4],
        max: 5,
        reviews: null,
        controls: ['Read more', 'Helpful', 'Report abuse'],
        presses: ['Read more', 'Helpful'],
    },
    review: {
        scores: [8.7],
        max: 10,
        reviews: null,
        controls: ['Helpful', 'Not helpful'],
        presses: ['Helpful'],
    },
};

for (const [name, expected] of Object.entries(examples)) {
    test(`${name}: reads scores and reviews and uses controls without changing the ratings`, async () => {
        const view = await loadPreview('rating', name);
        try {
            const before = await readings(view);
            assert.deepEqual(
                Array.from(before, (entry) => entry.value.score),
                expected.scores
            );
            assert.equal(
                new Set(before.map((entry) => entry.label)).size,
                before.length
            );
            for (const entry of before) {
                assert.deepEqual(Array.from(entry.actions), []);
                assert.equal(entry.value.max, expected.max);
                assert.equal(entry.value.reviewCount, expected.reviews);
            }
            assert.deepEqual(
                Array.from(
                    await view.agent.query({ kind: 'button' }),
                    (entry) => entry.label
                ),
                expected.controls
            );
            if (name === 'advanced')
                assert.deepEqual(
                    plain(before[0].value.breakdown),
                    [70, 17, 8, 4, 1].map((share, i) => ({
                        label: `${5 - i} star`,
                        score: 5 - i,
                        max: 5,
                        share,
                    }))
                );
            if (name === 'score') {
                assert.equal(before[0].value.breakdown.length, 7);
                assert.deepEqual(plain(before[0].value.breakdown[3]), {
                    label: 'Facilities',
                    score: 5.4,
                    max: 10,
                    share: null,
                });
            }
            if (['comment', 'review'].includes(name)) {
                assert(before[0].value.text.includes('Jese Leos'));
                assert(before[0].value.text.includes('An absolute bargain.'));
            }
            const presses = [];
            view.document.querySelectorAll('ui-button').forEach((host) =>
                host.addEventListener('action', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    assert.equal(event.cancelable, true);
                    presses.push(text(host));
                })
            );
            const focus = view.document.createElement('button');
            view.document.body.append(focus);
            focus.focus();
            const appearance = () =>
                [
                    ...view.document.querySelectorAll(
                        '#exampleWrapper svg, #exampleWrapper [style]'
                    ),
                ].map((el) => ({
                    classes: el.getAttribute('class'),
                    style: el.getAttribute('style'),
                }));
            const initialAppearance = appearance();
            for (let replay = 0; replay < 2; replay++) {
                presses.length = 0;
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert.deepEqual(presses, expected.presses);
                assert.deepEqual(plain(await readings(view)), plain(before));
                assert.deepEqual(appearance(), initialAppearance);
                assert.equal(view.document.activeElement, focus);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            const attempt = await view.agent.act({
                steps: [{ ref: before[0].ref, action: 'setValue', args: [1] }],
            });
            assert(
                !attempt.ok,
                'Existing reviews cannot be rewritten by an agent'
            );
            assert.deepEqual(plain(await readings(view)), plain(before));
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
    test(`${name}: stopping a selection restores focus and clears the overlay`, async () => {
        const view = await loadPreview('rating', name);
        try {
            const before = plain(await readings(view));
            const controller = new view.window.AbortController();
            const observer = new view.window.MutationObserver(() => {
                if (view.document.querySelector('.docs-agent-highlight'))
                    controller.abort();
            });
            observer.observe(view.document.body, {
                subtree: true,
                childList: true,
            });
            await view.window.simulateAgent(controller.signal);
            observer.disconnect();
            assert(controller.signal.aborted);
            assert.deepEqual(plain(await readings(view)), before);
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            await view.window.simulateAgent(controller.signal);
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

test('subsequent snapshots reflect updated scores, counts, breakdowns, and review text', async () => {
    const view = await loadPreview('rating', 'advanced');
    try {
        const host = view.document.querySelector('flowbite-rating'),
            root = host.firstElementChild;
        root.dataset.ratingScore = '4.8';
        root.dataset.ratingReviews = '1746';
        root.querySelector('p').textContent = '4.8 out of 5';
        root.querySelector('[data-rating-detail]').dataset.ratingShare = '69';
        await turn();
        const [entry] = await readings(view);
        assert.equal(entry.value.score, 4.8);
        assert.equal(entry.value.reviewCount, 1746);
        assert.equal(entry.value.breakdown[0].share, 69);
        assert(entry.value.text.includes('4.8 out of 5'));
        assert.deepEqual(plain(host.api.getDetails()), plain(entry.value));
        root.dataset.ratingScore = '';
        root.dataset.ratingReviews = 'unknown';
        await turn();
        assert.equal((await readings(view))[0].value.score, null);
        assert.equal((await readings(view))[0].value.reviewCount, null);
        root.dataset.ratingScore = '0';
        await turn();
        assert.equal((await readings(view))[0].value.score, 0);
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

test('review controls support direct clicks, cancellation, disabled state, and stopping during an action', async () => {
    const view = await loadPreview('rating', 'comment');
    try {
        const hosts = [...view.document.querySelectorAll('ui-button')];
        const helpful = hosts.find((el) => text(el) === 'Helpful');
        const sources = [];
        helpful.addEventListener('action', (event) => {
            sources.push(event.detail.source);
            event.preventDefault();
        });
        helpful.firstElementChild.click();
        assert.deepEqual(sources, ['programmatic']);
        helpful.setAttribute('disabled', '');
        await turn();
        helpful.firstElementChild.click();
        assert.equal(sources.length, 1);
        helpful.removeAttribute('disabled');
        await turn();
        const controller = new view.window.AbortController();
        hosts[0].addEventListener('action', () => controller.abort(), {
            once: true,
        });
        await view.window.simulateAgent(controller.signal);
        assert(controller.signal.aborted);
        assert.equal(sources.length, 1, 'No further actions after stopping');
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});
