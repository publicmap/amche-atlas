import { el, icon, layerThumb } from '../console/find-rows.js';
import { layerEye } from '../console/find-browse.js';

/** A map's credit as plain text: the card is one toggle, and the credit's links are in the map's attribution list. */
export function attributionLine(html) {
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    const text = template.content.textContent.replace(/\s+/g, ' ').trim();
    const line = el('span', 'footer-chip-attrib', text);
    line.title = text;
    return line;
}

/** A map's chip: its thumbnail and title open the layer editor (or `onOpen`), anywhere else shows or hides it. */
export function ribbonChip(layer, { onOpen = () => window.browserControl?.openLayerEditor(layer) } = {}) {
    const chip = el('span', 'footer-chip');
    const text = el('span', 'footer-chip-text');
    text.appendChild(el('span', 'footer-chip-title', layer.title || layer.id));
    if (layer.attribution) text.appendChild(attributionLine(layer.attribution));
    const eye = layerEye(layer);
    chip.append(layerThumb(layer, 28), text, eye);
    chip.title = `${layer.title || layer.id}: click to show or hide`;
    chip.addEventListener('click', (e) => {
        if (e.target.closest('.console-eye')) return;
        if (e.target.closest('.console-thumb, .footer-chip-title')) onOpen();
        else eye.click();
    });
    return chip;
}

export { icon };
