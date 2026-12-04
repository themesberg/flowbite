import { definePrimitive } from '@ui-sdk/core';
import { createParts } from '@ui-sdk/web';

export const flowbiteVideo = definePrimitive({
    name: 'flowbite-video',
    state: () => ({ value: {} }),
    api: (context) => {
        let video;
        const sync = () =>
            context.store.set({
                value: {
                    source:
                        video.currentSrc ||
                        video.getAttribute('src') ||
                        video.querySelector('source')?.getAttribute('src'),
                    status: video.error
                        ? 'error'
                        : video.ended
                        ? 'ended'
                        : !video.readyState
                        ? 'loading'
                        : video.paused
                        ? 'paused'
                        : 'playing',
                    currentTime: video.currentTime,
                    duration: Number.isFinite(video.duration)
                        ? video.duration
                        : null,
                    muted: video.muted,
                    volume: video.volume,
                    playbackRate: video.playbackRate,
                    seeking: video.seeking,
                    loop: video.loop,
                },
            });
        const number = (value, min, max, label) => {
            if (
                typeof value !== 'number' ||
                !Number.isFinite(value) ||
                value < min ||
                value > max
            )
                throw new Error(`${label} must be between ${min} and ${max}.`);
        };
        const events = [
            'loadedmetadata',
            'loadeddata',
            'durationchange',
            'timeupdate',
            'play',
            'playing',
            'pause',
            'ended',
            'volumechange',
            'ratechange',
            'seeking',
            'seeked',
            'emptied',
            'error',
        ];
        return {
            sync,
            play: async () => {
                await video.play();
                sync();
            },
            pause: () => {
                video.pause();
                sync();
            },
            seek: (seconds) => {
                if (!Number.isFinite(video.duration) || !video.readyState)
                    throw new Error(
                        'Wait for a video with a known duration before seeking.'
                    );
                number(seconds, 0, video.duration, 'Playback time');
                video.currentTime = seconds;
                sync();
            },
            setMuted: (muted) => {
                if (typeof muted !== 'boolean')
                    throw new Error('Muted must be a boolean.');
                video.muted = muted;
                sync();
            },
            setVolume: (volume) => {
                number(volume, 0, 1, 'Volume');
                video.volume = volume;
                sync();
            },
            setPlaybackRate: (rate) => {
                number(rate, 0.25, 4, 'Playback rate');
                video.playbackRate = rate;
                sync();
            },
            bind: (element) => {
                video = element;
                events.forEach((event) => video.addEventListener(event, sync));
                const observer = new MutationObserver(sync);
                observer.observe(video, {
                    subtree: true,
                    childList: true,
                    attributes: true,
                    attributeFilter: ['src', 'loop'],
                });
                sync();
                return () => {
                    observer.disconnect();
                    events.forEach((event) =>
                        video.removeEventListener(event, sync)
                    );
                };
            },
        };
    },
    slots: (slot) => ({
        root: slot({ bind: (element, part) => part.api.bind(element) }),
    }),
    agent: {
        actions: [
            'play',
            'pause',
            'seek',
            'setMuted',
            'setVolume',
            'setPlaybackRate',
        ],
    },
});

createParts(flowbiteVideo, {
    root: {
        tag: 'flowbite-video',
        display: 'contents',
        target: (element) => element.querySelector('video'),
        api: [
            'play',
            'pause',
            'seek',
            'setMuted',
            'setVolume',
            'setPlaybackRate',
            'sync',
        ],
    },
});
