import '../assets/agentic/video/video';
import { createAgent } from '@ui-sdk/web/agent';
import { elementOf } from '@ui-sdk/web/observe';
import { createHighlighter } from './docs-agent-highlight';
import {
    captureVideoState,
    restoreVideoState,
    waitForVideo,
} from './docs-video-preview-state';

function pause(milliseconds, signal) {
    return new Promise((resolve) => {
        if (signal.aborted) return resolve();
        const finish = () => {
            clearTimeout(timer);
            signal.removeEventListener('abort', finish);
            resolve();
        };
        const timer = setTimeout(finish, milliseconds);
        signal.addEventListener('abort', finish, { once: true });
    });
}

export function createVideoSimulation(wrapper) {
    const agent = createAgent();
    return async (signal) => {
        if (signal.aborted) return;
        const selection = createHighlighter();
        const videos = [...wrapper.querySelectorAll('video')];
        const saved = new Map(
            videos.map((video) => [video, captureVideoState(video)])
        );
        const restore = () => {
            selection.clear();
            return Promise.all(
                [...saved].map(([video, state]) =>
                    restoreVideoState(video, state)
                )
            );
        };
        const abort = () => {
            restore().catch(() => undefined);
        };
        signal.addEventListener('abort', abort, { once: true });
        try {
            for (const video of videos) {
                await waitForVideo(video);
                if (signal.aborted) break;
                const entry = (
                    await agent.query({ kind: 'flowbite-video' })
                ).find((entry) => elementOf(entry.ref) === video);
                if (signal.aborted) break;
                if (!entry || video.error || video.readyState < 2)
                    throw new Error('The video is unavailable.');
                selection.select(video, { cursorPlacement: 'top-left' });
                const act = async (action, args = []) => {
                    if (signal.aborted) return;
                    const result = await agent.act(
                        { steps: [{ ref: entry.ref, action, args }] },
                        { signal }
                    );
                    if (!result.ok && !signal.aborted)
                        throw new Error(
                            result.error?.message ||
                                'Unable to control the video.'
                        );
                };
                await pause(650, signal);
                // Preview playback silently, then restore the user's settings.
                await act('setMuted', [true]);
                await act('play');
                await pause(1200, signal);
                if (Number.isFinite(video.duration) && video.duration > 0) {
                    await act('seek', [Math.min(video.duration * 0.35, 10)]);
                    await pause(1000, signal);
                }
                await act('pause');
                await pause(650, signal);
            }
        } finally {
            signal.removeEventListener('abort', abort);
            try {
                await restore();
            } finally {
                selection.destroy();
            }
        }
    };
}
