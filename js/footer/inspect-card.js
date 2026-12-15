import { el } from '../console/find-rows.js';
import { activeLayers } from './footer-data.js';
import { ribbonChip } from './footer-panels.js';

function swatch(color) {
    const node = el('span', 'inspect-swatch');
    node.style.background = color;
    return node;
}

/** The layer's own inspect.onClick view (config/{atlas}.js), loaded over the feature's rows as in the marker panel. */
function handlerView(manager, f, layerId) {
    const config = manager._stateManager.getLayerConfig(layerId);
    if (!f.feature || !config?._sourceAtlas || !config.inspect?.onClick) return null;
    const view = el('div', 'inspect-handler');
    Object.assign(view.dataset, {
        needsHandler: 'true',
        atlas: config._sourceAtlas,
        handler: config.inspect.onClick,
        featureData: encodeURIComponent(JSON.stringify(f.feature))
    });
    view.appendChild(el('div', 'custom-html-container'));
    manager._loadInspectionHandlerHTML(view, layerId, f.featureId);
    return view;
}

function featureBlock(manager, f, title, layerId) {
    const block = el('div', 'inspect-feature');
    const rows = manager._buildFeatureRowsHTML(f);
    if (rows) {
        block.innerHTML = rows;
        if (f.pixelHex) block.querySelector('.feature-row-value')?.prepend(swatch(f.pixelHex));
        const view = handlerView(manager, f, layerId);
        if (view) block.prepend(view);
        return block;
    }
    const { fieldName, value } = manager._getBadgeLabelInfo(f);
    if (fieldName && fieldName !== title) block.appendChild(el('div', 'inspect-field', fieldName));
    const line = el('div', 'inspect-value');
    if (f.pixelHex) line.appendChild(swatch(f.pixelHex));
    line.appendChild(el('span', '', String((f.isRasterInspection ? f.featureId : value) ?? '')));
    block.appendChild(line);
    return block;
}

/** The map a feature came from, as the ribbon knows it (so its chip shares the ribbon's switch), else its live config. */
function layerOf(manager, layerId) {
    return activeLayers().find(l => l.id === layerId || l._prefixedId === layerId)
        || manager._stateManager.getLayerConfig(layerId)
        || { id: layerId };
}

/** The clicked feature, as the layer editor's feature card takes it (raster and style readings have none). */
function editorFeature(f, layerId) {
    const feature = f?.feature;
    if (!feature?.geometry || f.isRasterInspection || f.isStyleInspection) return null;
    return { type: 'Feature', id: feature.id, properties: { ...(feature.properties || {}) }, geometry: feature.geometry, layerId };
}

/**
 * One map's card in inspect mode: the map's ribbon chip (its thumbnail and title open the map in the
 * layer editor with this feature, its checkbox shows or hides it) over what the map says here.
 */
export function inspectCard(manager, layerId, features) {
    const layer = layerOf(manager, layerId);
    const title = layer.title || layerId;
    const card = el('section', 'inspect-card');
    const feature = editorFeature(features[0], layerId);
    const chip = ribbonChip(layer, { onOpen: () => window.browserControl?.openLayerEditor(layer, { feature }) });
    if (features.length > 1) chip.querySelector('.footer-chip-text')?.after(el('span', 'inspect-card-count', String(features.length)));
    const body = el('div', 'inspect-card-body');
    features.forEach(f => body.appendChild(featureBlock(manager, f, title, layerId)));
    card.append(chip, body);
    return card;
}
