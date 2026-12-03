// Carry the selected slide across the two isolated preview runtimes. Set the
// initial markup before either runtime starts, avoiding an animated reset.
export function captureCarouselPreview(frame) {
    const document = frame.contentDocument;
    const sdk = document.querySelector('ui-carousel');
    if (sdk?.api) {
        const page = sdk.api.getPage();
        const playing = sdk.api.isPlaying();
        sdk.api.pause();
        return { page, playing, resume: () => sdk.api.setPlaying(playing) };
    }
    const root = document.querySelector('[data-carousel]');
    if (!root) return;
    const instance = frame.contentWindow.FlowbiteInstances?.getInstance(
        'Carousel',
        root.id
    );
    if (!instance) return;
    const page = instance.getActiveItem().position + 1;
    const playing = root.getAttribute('data-carousel') === 'slide';
    instance.pause();
    return {
        page,
        playing,
        resume: () => {
            if (playing) instance.cycle();
        },
    };
}

export function prepareCarouselPreview(document, state) {
    if (!state) return;
    const sdk = document.querySelector('ui-carousel');
    if (sdk) {
        sdk.setAttribute('default-page', String(state.page));
        sdk.toggleAttribute('default-playing', state.playing);
        return;
    }
    const root = document.querySelector('[data-carousel]');
    if (!root) return;
    root.setAttribute('data-carousel', state.playing ? 'slide' : 'static');
    root.querySelectorAll('[data-carousel-item]').forEach((item, index) => {
        item.setAttribute(
            'data-carousel-item',
            index + 1 === state.page ? 'active' : ''
        );
    });
}
