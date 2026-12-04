// Keep the generator and an iframe's SVG, copy field, and SDK metadata in sync.
export function syncQRCodePreview(preview, generator) {
    const code = preview?.getElementById('qrcode');
    const svg = generator?.querySelector('svg');
    if (!code || !svg || !generator.dataset.qrValue) return;
    code.replaceChildren(preview.importNode(svg, true));
    code.dataset.qrValue = generator.dataset.qrValue;
    code.dataset.qrLevel = generator.dataset.qrLevel;
    code.setAttribute('aria-label', `QR code for ${generator.dataset.qrValue}`);
    const input = preview.getElementById('npm-install-copy-button');
    if (input) input.value = generator.dataset.qrValue;
    preview.querySelector('flowbite-qr-code')?.api?.sync();
}
