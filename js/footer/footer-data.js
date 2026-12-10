import { LayerOrderManager } from '../layer-order-manager.js';
import { atlasName, atlasLayers, isLayerActive, atlasesForSelector } from '../console/find-browse.js';
import { matches, layerMatches } from './footer-search.js';
import { atlasInScope, layerInScope } from './search-scope.js';

export const atlasTab = (id) => `atlas:${id}`;
export const tabAtlas = (tab) => (tab?.startsWith('atlas:') ? tab.slice(6) : null);

export function currentAtlas() {
    return window.layerRegistry?.getCurrentAtlas?.() || 'index';
}

export function indexAtlas() {
    return window.layerRegistry?._indexAtlasId || 'index';
}

export function activeLayers() {
    const groups = window.layerControl?._state?.groups || [];
    const urlManager = window.urlManager;
    if (!urlManager) return [];
    const visible = [];
    groups.forEach((group, index) => {
        if (group.id === 'locations' || !urlManager.isGroupActive(index)) return;
        const registryLayer = window.layerRegistry?.getLayer?.(group.id, null, true);
        visible.push(registryLayer ? { ...registryLayer, ...group } : group);
    });
    return LayerOrderManager.mapOrderToUrlOrder(visible);
}

export function ownerOf(layer) {
    return layer._sourceAtlas || currentAtlas();
}

/** Atlas ids in tab order: index, the current atlas (after its parent atlas, if it is a child), then each atlas the active maps come from, in stack order. */
export function atlasOrder(layers = activeLayers()) {
    const parent = window.layerRegistry?.getAtlasParent?.(currentAtlas());
    const ids = [indexAtlas(), ...(parent ? [parent] : []), currentAtlas(), ...layers.map(ownerOf)];
    return [...new Set(ids)].filter(id => window.layerRegistry?.getAtlasMetadata(id));
}

/** The atlases whose area meets the map's view, smallest first, as Find's atlas list orders them - those not already in `shown`. */
export function nearbyAtlases(shown = []) {
    const skip = new Set(shown);
    return atlasesForSelector().entries
        .filter(entry => entry.inView && !skip.has(entry.id))
        .map(entry => entry.id);
}

export function atlasCounts(layers = activeLayers()) {
    const counts = new Map();
    layers.forEach(layer => counts.set(ownerOf(layer), (counts.get(ownerOf(layer)) || 0) + 1));
    return counts;
}

const seen = new Map();

/** An atlas's ribbon (the selected tab's): its maps that are on or start on, plus any switched off since, so they can be switched back. */
const keyOf = (layer) => layer._prefixedId || layer.id;

export function ribbonLayers(layers = activeLayers(), atlas = currentAtlas()) {
    const remembered = seen.get(atlas) || new Set();
    seen.set(atlas, remembered);
    const byKey = new Map();
    atlasLayers(atlas).forEach(layer => byKey.set(keyOf(layer), layer));
    layers.filter(layer => ownerOf(layer) === atlas).forEach(layer => byKey.set(keyOf(layer), { ...byKey.get(keyOf(layer)), ...layer }));
    const list = [...byKey.values()].filter(layer =>
        layer.id !== 'locations' && (layer.initiallyChecked || isLayerActive(layer) || remembered.has(keyOf(layer))));
    list.forEach(layer => remembered.add(keyOf(layer)));
    return list;
}

/**
 * The atlases a search finds - by name, area or description, or by any of their maps, kept to the view
 * when the search is (js/footer/search-scope.js) - each with how many of its maps match and the first
 * of them; the current atlas first, then those with most matches.
 */
export function searchAtlases(query, current = currentAtlas()) {
    const found = (window.layerRegistry?.getAllAtlasMetadata() || []).map(([id, meta]) => {
        const hits = atlasLayers(id).filter(layer => layerMatches(layer, query) && layerInScope(layer));
        const named = matches(query, meta?.name, id, meta?.areaOfInterest, meta?.description);
        return { id, maps: hits.length, top: hits[0]?.title || hits[0]?.id || '', named, inScope: atlasInScope(id) };
    }).filter(a => a.id === current || (a.inScope && (a.maps || a.named)));
    found.sort((a, b) => (b.id === current) - (a.id === current) || b.named - a.named || b.maps - a.maps);
    return new Map(found.map(a => [a.id, a]));
}

export { atlasName, atlasLayers };
