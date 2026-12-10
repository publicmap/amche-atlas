import { atlasLayers, isLayerActive, setLayerActive } from '../console/find-browse.js';
import * as markerRegistry from '../marker-registry.js';
import { markerManager } from './footer-rows.js';

const HOSTS = new Set(['amche.in', 'www.amche.in']);

export const placeSlug = (name) => String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/**
 * A place's `url`: an app link (`layers=…`, `?…#z/lat/lng`, or a full link to this app) or any other
 * link. Returns `{ href }` for the latter, `{ params, camera }` for an app link, and
 * `{ href }` too when an app link asks for another atlas, which can only be opened.
 */
export function parseView(url, atlasId = window.layerRegistry?.getCurrentAtlas?.()) {
    const raw = String(url ?? '').trim();
    if (!raw) return null;
    let search = '';
    let hash = '';
    if (/^[a-z][a-z0-9+.-]*:\/\//i.test(raw)) {
        const link = new URL(raw);
        if (link.host !== location.host && !HOSTS.has(link.host)) return { href: link.href };
        search = link.search;
        hash = link.hash;
    } else {
        const [head, ...rest] = raw.split('#');
        search = head.replace(/^[?&]/, '');
        hash = rest.length ? `#${rest.join('#')}` : '';
    }
    const params = new URLSearchParams(search);
    const atlas = params.get('atlas');
    if (atlas && atlas !== atlasId) return { href: `${location.origin}${location.pathname}?${params}${hash}` };
    params.delete('atlas');
    return { params, camera: parseCamera(hash) };
}

export function parseCamera(hash) {
    const [zoom, lat, lng, bearing, pitch] = String(hash).replace(/^#/, '').split('/').map(Number);
    return Number.isFinite(zoom) && Number.isFinite(lat) && Number.isFinite(lng)
        ? { center: [lng, lat], zoom, bearing: bearing || 0, pitch: pitch || 0 }
        : null;
}

const RESERVED = new Set(['id', '_originalJson']);

/** The maps of `layers=`, added to those already on: a missing one is switched on, one with changes of its own is added with them. */
async function applyLayers(param, atlasId, activated) {
    const control = window.layerControl;
    const entries = window.urlManager?.parseLayersFromUrl(param) || [];
    const maps = atlasLayers(atlasId);
    for (const entry of entries) {
        if (entry.id === 'locations') continue;
        const found = maps.find(l => l.id === entry.id || l._prefixedId === entry.id) || window.layerRegistry?.getLayer(entry.id, null, true);
        const layer = found && { ...found, _prefixedId: found._prefixedId || found.id };
        if (!layer) continue;
        const changes = Object.keys(entry).filter(key => !RESERVED.has(key));
        const wasOn = isLayerActive(layer);
        if (!changes.length) {
            if (!wasOn) {
                setLayerActive(layer, true);
                activated.push(layer);
            }
            continue;
        }
        if (wasOn) setLayerActive(layer, false);
        await control?._addLayerDirectly({ ...layer, ...entry, _editedFields: changes });
        if (!wasOn) activated.push(layer);
    }
}

export function applyMarkers(param) {
    const manager = markerManager();
    const urlIds = [];
    const markerIds = [];
    markerRegistry.parseMarkersParam(param).forEach(entry => {
        urlIds.push(entry.id);
        if ([...manager._markers.values()].some(m => m.urlId === entry.id)) return;
        markerRegistry.set(entry.id, entry);
        const id = manager.addMarker({ lng: entry.lng, lat: entry.lat }, [], { dock: true, saved: true, urlId: entry.id, select: false });
        if (manager._markers.get(id)) manager._markers.get(id).viewOnly = true;
        markerIds.push(id);
    });
    return { urlIds, markerIds };
}

function applyTerrain(value) {
    const control = window.terrain3DControl;
    const amount = parseFloat(value);
    if (!control || !Number.isFinite(amount)) return;
    if (amount === 0) control.setEnabled(false);
    else {
        control.setExaggeration(amount);
        control.setEnabled(true);
    }
}

/** Applies an app link's parameters on top of the map as it is; returns what it added, so it can be taken off again. */
export async function applyView(view, atlasId) {
    const added = { layers: [], urlIds: [], markerIds: [] };
    const { params } = view;
    if (params.get('terrain')) applyTerrain(params.get('terrain'));
    if (params.get('markers')) Object.assign(added, applyMarkers(params.get('markers')));
    if (params.get('layers')) await applyLayers(params.get('layers'), atlasId, added.layers);
    return added;
}

/** Moves the camera, then keeps `#slug` in the address once Mapbox's own position hash has been written over it. */
export function moveCamera(map, camera, slug) {
    if (!map) return;
    const keep = () => setTimeout(() => history.replaceState(history.state, '', `${location.pathname}${location.search}#${slug}`), 400);
    map.once('moveend', keep);
    if (camera) map.easeTo({ ...camera, duration: 800 });
    else keep();
}
