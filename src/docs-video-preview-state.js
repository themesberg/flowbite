export function captureVideoState(video) {
    return {
        time: video.currentTime,
        paused: video.paused,
        muted: video.muted,
        volume: video.volume,
        rate: video.playbackRate,
    };
}

export async function restoreVideoState(video, state) {
    video.pause();
    if (video.readyState && Math.abs(video.currentTime - state.time) > 0.01) {
        await new Promise((resolve) => {
            const finish = () => {
                clearTimeout(timer);
                video.removeEventListener('seeked', finish);
                video.removeEventListener('error', finish);
                resolve();
            };
            const timer = setTimeout(finish, 4000);
            video.addEventListener('seeked', finish, { once: true });
            video.addEventListener('error', finish, { once: true });
            video.currentTime = state.time;
        });
    }
    video.volume = state.volume;
    video.playbackRate = state.rate;
    video.muted = state.muted;
    if (!state.paused) await video.play();
    video.closest('flowbite-video')?.api?.sync();
}

export function waitForVideo(video) {
    if (video.readyState >= 2 || video.error) return Promise.resolve();
    return new Promise((resolve) => {
        const finish = () => {
            clearTimeout(timer);
            video.removeEventListener('loadeddata', finish);
            video.removeEventListener('error', finish);
            resolve();
        };
        const timer = setTimeout(finish, 8000);
        video.addEventListener('loadeddata', finish, { once: true });
        video.addEventListener('error', finish, { once: true });
        video.preload = 'auto';
    });
}
