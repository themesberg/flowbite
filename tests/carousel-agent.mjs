import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { carousel as createCarousel } from '@ui-sdk/core/carousel';

const source = await readFile(
    new URL('../src/docs-agent-carousel.js', import.meta.url),
    'utf8'
);

// Exercise the simulation with the installed carousel's real state API. Only
// measurement, agent transport, and overlay drawing need DOM stand-ins.
function fixture({
    page = 2,
    playing = false,
    indicators = false,
    autoplay = false,
    interrupt,
    failure,
} = {}) {
    const controller = new AbortController();
    const calls = [];
    const highlights = [];
    let destroyed = false;
    const node = new EventTarget();
    const instance = createCarousel({
        defaultPage: page,
        defaultPlaying: playing,
        loop: true,
    });
    node.api = { ...instance.api, getPageCount: () => 5 };
    node.getAttribute = () => 'Example carousel';
    const viewport = { name: 'viewport' };
    const controls = {
        'ui-carousel-next button': {
            name: 'next',
            querySelector: () => ({ name: 'next circle' }),
        },
        'ui-carousel-previous button': {
            name: 'previous',
            querySelector: () => ({ name: 'previous circle' }),
        },
        'ui-carousel-viewport': viewport,
    };
    const items = indicators
        ? [1, 2, 3, 4, 5].map((number) => ({
              getAttribute: () => String(number),
          }))
        : [];
    items.forEach((item) => {
        controls[
            `ui-carousel-indicator[page="${item.getAttribute('page')}"] button`
        ] = { name: 'indicator', querySelector: () => null };
    });
    if (autoplay)
        controls['ui-carousel-play-toggle button'] = { name: 'play toggle' };
    node.querySelector = (selector) => controls[selector];
    node.querySelectorAll = () => items;
    const wrapper = { querySelector: () => node };
    const context = vm.createContext({
        setTimeout: (callback) => setTimeout(callback, 1),
        clearTimeout,
        createAgent: () => ({
            snapshot: async () => [
                {
                    component: 'carousel',
                    label: 'Example carousel',
                    ref: 'carousel-1',
                    actions: ['pause', 'play', 'next', 'previous', 'setPage'],
                },
            ],
            act: async ({ steps: [step] }) => {
                assert.equal(step.ref, 'carousel-1');
                assert.equal(
                    controller.signal.aborted,
                    false,
                    'no actions after cancellation'
                );
                calls.push(step.action);
                if (interrupt === step.action) controller.abort();
                // A transport can finish a mutation after cancellation.
                await Promise.resolve();
                instance.api[step.action](...step.args);
                node.dispatchEvent(new Event('pagechangecomplete'));
                return failure === step.action
                    ? { ok: false, error: { message: 'Action failed' } }
                    : { ok: true };
            },
        }),
        createHighlighter: () => ({
            select: (target, options) => {
                assert.ok(target);
                highlights.push({
                    name: target.name,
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
        calls,
        highlights,
        controller,
        instance,
        run: () => context.createCarouselSimulation(wrapper)(controller.signal),
        assertRestored() {
            assert.equal(instance.api.getPage(), page);
            assert.equal(instance.api.isPlaying(), playing);
            if (calls.length) assert.ok(destroyed);
            instance.destroy();
        },
    };
}

for (const options of [
    { page: 1, playing: true, indicators: true, autoplay: true },
    { page: 2 },
    { page: 1, indicators: true },
    { page: 3 },
]) {
    test(`carousel sequence restores page ${options.page}, playback ${Boolean(
        options.playing
    )}, and uses the available controls`, async () => {
        const view = fixture(options);
        await view.run();
        assert.deepEqual(view.calls, [
            'pause',
            'next',
            'previous',
            ...(options.indicators ? ['setPage'] : []),
            ...(options.autoplay ? ['play', 'pause'] : []),
        ]);
        assert.ok(
            view.highlights.some(
                (item) =>
                    item.name === 'viewport' && item.placement === 'top-left'
            )
        );
        assert.ok(
            view.highlights.some(
                (item) =>
                    item.name === 'next circle' &&
                    item.placement === 'bottom-right'
            )
        );
        view.assertRestored();
    });
}

test('interrupting every action restores mutations that finish after abort', async () => {
    for (const interrupt of ['pause', 'next', 'previous', 'setPage', 'play']) {
        const view = fixture({
            page: 3,
            playing: true,
            indicators: true,
            autoplay: true,
            interrupt,
        });
        await view.run();
        assert.ok(view.controller.signal.aborted, interrupt);
        view.assertRestored();
    }
});

test('failed actions restore page and playback before reporting the failure', async () => {
    for (const failure of ['pause', 'next', 'previous', 'setPage', 'play']) {
        const view = fixture({
            page: 3,
            playing: true,
            indicators: true,
            autoplay: true,
            failure,
        });
        await assert.rejects(view.run(), /Action failed/);
        view.assertRestored();
    }
});

test('an already stopped preview performs no actions', async () => {
    const view = fixture({ page: 2, playing: true });
    view.controller.abort();
    await view.run();
    assert.deepEqual(view.calls, []);
    assert.deepEqual(view.highlights, []);
    view.assertRestored();
});

test('installed SDK uses one-based pages and cancelable page and playback changes', () => {
    const instance = createCarousel({
        defaultPage: 3,
        onPageChange: (_, details) => details.cancel(),
        onPlayingChange: (_, details) => details.cancel(),
    });
    assert.equal(instance.api.next(), false);
    assert.equal(instance.api.setPage(1), false);
    assert.equal(instance.api.getPage(), 3);
    assert.equal(instance.api.play(), false);
    assert.equal(instance.api.isPlaying(), false);
    instance.destroy();
});
