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

export function ribbonChip(layer) {
    const chip = el('span', 'footer-chip');
    chip.title = layer.title || layer.id;
    chip.append(layerThumb(layer, 20), el('span', 'footer-chip-title', layer.title || layer.id), layerEye(layer));
    return chip;
}

export { icon };
