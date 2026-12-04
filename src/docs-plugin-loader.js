// Plugin dependencies are loaded only by their own documentation iframes.
export function startPluginExample(examples) {
    const wrapper = document.getElementById('exampleWrapper');
    const name = wrapper?.dataset.pluginExample;
    if (!name || !examples[name]) return;
    window.docsPluginReady = (async () => {
        if (document.readyState !== 'complete')
            await new Promise((resolve) =>
                window.addEventListener('load', resolve, { once: true })
            );
        await document.fonts.ready;
        const instance = await examples[name]({ preview: true });
        window.docsPluginInstance = instance;
        // Reserve the first page of rows while filtering or changing pages.
        if (name.startsWith('datatables/')) {
            instance.containerDOM.style.minHeight = `${
                instance.containerDOM.getBoundingClientRect().height
            }px`;
        }
        document.dispatchEvent(new CustomEvent('docs:plugin-ready'));
        return instance;
    })();
    // The preview controller reports a failed setup without leaving a blank card.
    window.docsPluginReady.catch((error) => {
        console.error(error);
    });
}
