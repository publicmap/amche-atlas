import { el, icon } from '../console/find-rows.js';
import { layerRow, layerEye } from '../console/find-browse.js';
import { layerThumb } from '../console/find-rows.js';
import { layerMatches } from './footer-search.js';
import { atlasName, atlasLayers, activeLayers, ownerOf } from './footer-data.js';

function emptyNote(query) {
    return el('div', 'footer-note-text footer-empty', query ? `Nothing matches "${query}".` : 'No maps are on.');
}

export function atlasPanel(atlasId, query = '') {
    const body = el('div', 'footer-list');
    const all = atlasLayers(atlasId);
    const layers = all.filter(layer => layerMatches(layer, query));
    const head = el('div', 'footer-panel-head');
    head.appendChild(el('span', 'footer-panel-count', query ? `${layers.length} of ${all.length} maps` : `${all.length} maps`));
    body.appendChild(head);
    if (!layers.length) body.appendChild(emptyNote(query));
    layers.forEach(layer => body.appendChild(layerRow(layer)));
    return body;
}

export function dataPanel(query = '') {
    const body = el('div', 'footer-list');
    const head = el('div', 'footer-panel-head');
    head.append(el('span', 'footer-panel-title', 'Data on the map'));
    body.appendChild(head);
    const layers = activeLayers().filter(layer => layerMatches(layer, query));
    if (!layers.length) body.appendChild(emptyNote(query));
    layers.forEach(layer => body.appendChild(layerRow(layer, { meta: atlasName(ownerOf(layer)) })));
    return body;
}

/** A map's credit as text, keeping only its http(s) links. */
export function attributionLine(html) {
    const line = el('span', 'footer-chip-attrib');
    const template = document.createElement('template');
    template.innerHTML = String(html || '');
    const copy = (node) => {
        if (node.nodeType === Node.TEXT_NODE) return [document.createTextNode(node.textContent)];
        const children = [...node.childNodes].flatMap(copy);
        const href = node.nodeName === 'A' ? node.getAttribute('href') : null;
        if (!href || !/^https?:\/\//i.test(href)) return children;
        const link = el('a');
        Object.assign(link, { href, target: '_blank', rel: 'noopener noreferrer' });
        link.append(...children);
        link.addEventListener('click', (e) => e.stopPropagation());
        return [link];
    };
    line.append(...[...template.content.childNodes].flatMap(copy));
    line.title = line.textContent.trim();
    return line;
}

export function ribbonChip(layer) {
    const chip = el('span', 'footer-chip');
    const text = el('span', 'footer-chip-text');
    text.appendChild(el('span', 'footer-chip-title', layer.title || layer.id));
    text.title = layer.title || layer.id;
    if (layer.attribution) text.appendChild(attributionLine(layer.attribution));
    chip.append(layerThumb(layer, 28), text, layerEye(layer));
    return chip;
}

export { icon };
