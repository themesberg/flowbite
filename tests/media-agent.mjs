import assert from 'node:assert/strict';
import test from 'node:test';
import { loadPreview, turn } from './helpers/agent-preview.mjs';

const plain = (value) => JSON.parse(JSON.stringify(value));
const query = (view, kind) => view.agent.query({ kind });
const act = async (view, kind, action, args = []) => {
    const [entry] = await query(view, kind);
    return view.agent.act({ steps: [{ ref: entry.ref, action, args }] });
};

for (const name of [
    'default',
    'link-colors',
    'dark-mode',
    'max-width',
    'not-format',
]) {
    test(`typography/${name}: reads semantic content, follows links, restores scroll, and replays`, async () => {
        const view = await loadPreview('typography', name);
        try {
            const host = view.document.querySelector('flowbite-typography');
            const article = host.firstElementChild;
            const wrapper = view.document.getElementById('exampleWrapper');
            wrapper.scrollTop = 13;
            const [entry] = await query(view, 'flowbite-typography');
            assert.equal(
                entry.value.title,
                article.querySelector('h1').textContent.trim()
            );
            assert.ok(
                entry.value.blocks.some(
                    (item) => item.type === 'h1' && item.level === 1
                )
            );
            assert.ok(
                entry.value.blocks.some(
                    (item) => item.type === 'p' && item.text
                )
            );
            assert.equal(
                entry.value.links.length,
                article.querySelectorAll('a').length
            );
            let actions = 0;
            host.addEventListener('action', (event) => {
                assert.equal(event.detail.source, 'agent');
                assert.equal(
                    event.detail.value.href,
                    article.querySelector('a').getAttribute('href')
                );
                actions++;
                event.preventDefault();
            });
            for (let replay = 0; replay < 2; replay++) {
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                assert.equal(wrapper.scrollTop, 13);
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.equal(actions, 2);
            assert.equal(
                (
                    await act(view, 'flowbite-typography', 'activate', [
                        'missing',
                    ])
                ).ok,
                false
            );
            article.querySelector('a').setAttribute('aria-disabled', 'true');
            await turn();
            assert.equal(
                (
                    await act(view, 'flowbite-typography', 'activate', [
                        entry.value.links[0].value,
                    ])
                ).ok,
                false
            );
            article.querySelector('h1').textContent = 'Updated article';
            await turn();
            assert.equal(
                (await query(view, 'flowbite-typography'))[0].value.title,
                'Updated article'
            );
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('typography: cancellation restores scroll and disconnected articles leave the active snapshot', async () => {
    const view = await loadPreview('typography', 'default');
    try {
        const wrapper = view.document.getElementById('exampleWrapper');
        wrapper.scrollTop = 27;
        const controller = new view.window.AbortController();
        const running = view.window.simulateAgent(controller.signal);
        controller.abort();
        await running;
        assert.equal(wrapper.scrollTop, 27);
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
        const host = view.document.querySelector('flowbite-typography');
        host.remove();
        await turn();
        assert.equal(
            (await query(view, 'flowbite-typography')).filter(
                (item) => !item.offPage
            ).length,
            0
        );
        wrapper.append(host);
        await turn();
        assert.equal(
            (await query(view, 'flowbite-typography')).filter(
                (item) => !item.offPage
            ).length,
            1
        );
    } finally {
        view.close();
    }
});

for (const name of [
    'default',
    'input',
    'card',
    'profile',
    'loading',
    'success',
    'expired',
]) {
    test(`qr-code/${name}: reads payload and status, uses real SDK controls, and restores after replay and abort`, async () => {
        const view = await loadPreview('qr-code', name);
        try {
            const [initial] = await query(view, 'flowbite-qr-code');
            assert.equal(initial.value.payload, 'https://flowbite.com');
            assert.equal(initial.value.correctionLevel, 'M');
            assert.equal(
                initial.value.status,
                name === 'success'
                    ? 'scanned'
                    : ['loading', 'expired'].includes(name)
                    ? name
                    : 'ready'
            );
            let actions = 0;
            view.document.querySelectorAll('ui-button').forEach((button) =>
                button.addEventListener('action', (event) => {
                    assert.equal(event.detail.source, 'agent');
                    actions++;
                })
            );
            for (let replay = 0; replay < 2; replay++) {
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                await turn();
                assert.deepEqual(
                    plain((await query(view, 'flowbite-qr-code'))[0].value),
                    plain(initial.value)
                );
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.equal(
                actions,
                view.document.querySelectorAll('ui-button').length * 2
            );
            const controller = new view.window.AbortController();
            view.document
                .querySelectorAll('ui-button')
                .forEach((button) =>
                    button.addEventListener(
                        'action',
                        () => controller.abort(),
                        { once: true }
                    )
                );
            const running = view.window.simulateAgent(controller.signal);
            if (!view.document.querySelector('ui-button')) controller.abort();
            await running;
            await turn();
            assert.deepEqual(
                plain((await query(view, 'flowbite-qr-code'))[0].value),
                plain(initial.value)
            );
            assert.equal(
                view.document.querySelector('.docs-agent-highlight'),
                null
            );
            const code = view.document.getElementById('qrcode');
            code.dataset.qrValue = 'updated@example.com';
            code.dataset.qrLevel = 'H';
            await turn();
            const [updated] = await query(view, 'flowbite-qr-code');
            assert.equal(updated.value.payload, 'updated@example.com');
            assert.equal(updated.value.correctionLevel, 'H');
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('QR clipboard: native copy uses the current input and failed access never reports success', async () => {
    const view = await loadPreview('qr-code', 'input');
    try {
        const input = view.document.querySelector('input');
        input.value = 'https://example.com/new';
        const copies = [];
        Object.defineProperty(view.window.navigator, 'clipboard', {
            configurable: true,
            value: { writeText: async (text) => copies.push(text) },
        });
        const button = view.document.querySelector('ui-button button');
        button.click();
        await turn();
        assert.deepEqual(copies, ['https://example.com/new']);
        view.window.navigator.clipboard.writeText = () =>
            Promise.reject(new Error('Denied'));
        button.click();
        await Promise.resolve();
        await Promise.resolve();
        const control = view.document.querySelector('ui-button');
        assert.notEqual(
            control.querySelector('[data-clipboard-status]').textContent,
            'Copied to clipboard.'
        );
        await turn();
        assert.deepEqual(view.errors, []);
    } finally {
        view.close();
    }
});

function media(view) {
    const video = view.document.querySelector('video');
    const state = {
        currentTime: 3,
        duration: 30,
        readyState: 4,
        paused: true,
        muted: false,
        volume: 0.6,
        playbackRate: 1.25,
        ended: false,
        seeking: false,
        error: null,
    };
    for (const key of Object.keys(state))
        Object.defineProperty(video, key, {
            configurable: true,
            get: () => state[key],
            set: (value) => {
                state[key] = value;
                if (key === 'currentTime')
                    queueMicrotask(() =>
                        video.dispatchEvent(new view.window.Event('seeked'))
                    );
            },
        });
    const events = [];
    video.play = async () => {
        events.push('play');
        state.paused = false;
        video.dispatchEvent(new view.window.Event('play'));
    };
    video.pause = () => {
        events.push('pause');
        state.paused = true;
        video.dispatchEvent(new view.window.Event('pause'));
    };
    video.dispatchEvent(new view.window.Event('loadeddata'));
    return { video, state, events };
}

for (const name of [
    'default',
    'autoplay',
    'muted',
    'width',
    'height',
    'responsive',
    'custom-styles',
]) {
    test(`video/${name}: reads native playback, plays and seeks through SDK, restores media settings`, async () => {
        const view = await loadPreview('video', name);
        try {
            const { video, state, events } = media(view);
            const initial = { ...state };
            const [entry] = await query(view, 'flowbite-video');
            assert.equal(entry.value.duration, 30);
            assert.equal(entry.value.currentTime, 3);
            assert.ok(entry.actions.includes('seek'));
            assert.ok(entry.actions.includes('play'));
            for (let replay = 0; replay < 2; replay++) {
                await view.window.simulateAgent(
                    new view.window.AbortController().signal
                );
                assert.deepEqual(state, initial);
                assert.deepEqual(
                    plain((await query(view, 'flowbite-video'))[0].value),
                    plain(entry.value)
                );
                assert.equal(
                    view.document.querySelector('.docs-agent-highlight'),
                    null
                );
            }
            assert.equal(events.filter((event) => event === 'play').length, 2);
            video.currentTime = 8;
            video.dispatchEvent(new view.window.Event('timeupdate'));
            assert.equal(
                (await query(view, 'flowbite-video'))[0].value.currentTime,
                8
            );
            for (const [action, args] of [
                ['seek', [-1]],
                ['seek', [31]],
                ['setMuted', ['true']],
                ['setVolume', [2]],
                ['setPlaybackRate', [0]],
            ])
                assert.equal(
                    (await act(view, 'flowbite-video', action, args)).ok,
                    false,
                    action
                );
            assert.equal(
                (await act(view, 'flowbite-video', 'setVolume', [0.2])).ok,
                true
            );
            assert.equal(video.volume, 0.2);
            assert.equal(
                (await act(view, 'flowbite-video', 'setPlaybackRate', [2])).ok,
                true
            );
            assert.equal(video.playbackRate, 2);
            assert.deepEqual(view.errors, []);
        } finally {
            view.close();
        }
    });
}

test('video: abort during play restores sound, position, and paused state; rejected play is reported', async () => {
    const view = await loadPreview('video', 'default');
    try {
        const { video, state } = media(view);
        const initial = { ...state };
        const controller = new view.window.AbortController();
        video.addEventListener('play', () => controller.abort(), {
            once: true,
        });
        await view.window.simulateAgent(controller.signal);
        assert.ok(controller.signal.aborted);
        assert.deepEqual(state, initial);
        video.play = () => Promise.reject(new Error('Playback blocked'));
        assert.equal((await act(view, 'flowbite-video', 'play')).ok, false);
        state.readyState = 0;
        state.duration = NaN;
        assert.equal(
            (await act(view, 'flowbite-video', 'seek', [5])).ok,
            false
        );
        assert.equal(
            view.document.querySelector('.docs-agent-highlight'),
            null
        );
    } finally {
        view.close();
    }
});

test('video: a playing video resumes with its original settings after the preview', async () => {
    const view = await loadPreview('video', 'muted');
    try {
        const { state } = media(view);
        state.paused = false;
        state.muted = true;
        const initial = { ...state };
        await view.window.simulateAgent(
            new view.window.AbortController().signal
        );
        assert.deepEqual(state, initial);
    } finally {
        view.close();
    }
});
