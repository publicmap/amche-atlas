import { icon } from '../console/find-rows.js';
import { sanitizeId } from '../shorthand-id-utils.js';
import { isLayerActive, setLayerActive } from '../console/find-browse.js';
import { parseView, applyView, moveCamera, placeSlug } from './place-view.js';
import { markerManager, locTab } from './footer-rows.js';

export const placeTab = (atlasId, id) => `place:${atlasId}:${id}`;
export const tabPlace = (tab) => (tab?.startsWith('place:') ? tab.slice(6) : null);

function parseBbox(value) {
    const box = (Array.isArray(value) ? value : String(value ?? '').split(',')).map(Number);
    return box.length === 4 && box.every(Number.isFinite) ? box : null;
}

/** The Point features of an atlas's `geojson`: the places it lists in the Locations row. */
export function atlasPlaces(atlasId) {
    const features = window.layerRegistry?.getAtlasMetadata(atlasId)?.geojson?.features || [];
    return features
        .filter(f => f?.geometry?.type === 'Point' && f.properties?.name)
        .map(f => {
            const [lng, lat] = f.geometry.coordinates.map(Number);
            const name = String(f.properties.name);
            return {
                id: sanitizeId(f.properties.id || name), name, description: f.properties.description || '', lng, lat,
                zoom: Number(f.properties.zoom) || 14, bbox: parseBbox(f.properties.bbox), url: f.properties.url ? String(f.properties.url) : '',
                slug: placeSlug(name)
            };
        })
        .filter(p => p.id && Number.isFinite(p.lng) && Number.isFinite(p.lat));
}

/** Row tabs for an atlas's places, skipping those already on the map as a location. */
export function placeItems(atlasId) {
    const manager = markerManager();
    const taken = new Set([...(manager?._markers.values() || [])].map(m => m.urlId));
    return atlasPlaces(atlasId)
        .filter(p => !taken.has(p.id))
        .map(p => ({ id: placeTab(atlasId, p.id), icon: icon('geo-alt'), label: p.name, place: true, lngLat: [p.lng, p.lat] }));
}

/** Drop a saved location on the place and fly to it; returns the new location's tab. */
export function openPlace(tab) {
    const [atlasId, ...rest] = tabPlace(tab).split(':');
    const place = atlasPlaces(atlasId).find(p => p.id === rest.join(':'));
    return place ? activatePlace(place, atlasId) : null;
}

/** Selecting a place: its view, or a saved location on it, and the camera there. */
export function activatePlace(place, atlasId) {
    revertPlace();
    const manager = markerManager();
    const map = window.map;
    if (!manager) return null;
    const view = place.url ? parseView(place.url, atlasId) : null;
    if (view?.href) {
        window.open(view.href, view.href.startsWith(location.origin) ? '_self' : '_blank', 'noopener');
        return null;
    }
    const camera = view?.camera || (place.bbox ? null : { center: [place.lng, place.lat], zoom: Math.max(map?.getZoom() || 0, place.zoom) });
    if (place.bbox && !view?.camera) map?.fitBounds([[place.bbox[0], place.bbox[1]], [place.bbox[2], place.bbox[3]]], { padding: 40, duration: 600 });
    else moveCamera(map, camera, place.slug);
    if (view?.params?.get('markers')) {
        current = { place, urlIds: new Set(), layers: [], markerIds: [] };
        return applyRest(view, atlasId);
    }
    current = { place, urlIds: new Set([place.id]), layers: [], markerIds: [] };
    const markerId = manager.addMarker({ lng: place.lng, lat: place.lat }, [], { dock: true, saved: true, urlId: place.id });
    if (view) applyRest(view, atlasId);
    return markerId ? locTab(markerId) : null;
}

async function applyRest(view, atlasId) {
    const added = await applyView(view, atlasId);
    if (current) Object.assign(current, { layers: added.layers, markerIds: added.markerIds });
    added.urlIds.forEach(id => current?.urlIds.add(id));
    return null;
}

let current = null;

function revertPlace() {
    current?.layers.forEach(layer => { if (isLayerActive(layer)) setLayerActive(layer, false); });
    current?.markerIds.forEach(id => markerManager()?.removeMarker(id));
    current = null;
}

// Mapbox's own position hash overwrites the address within moments of the map starting
let startHash = typeof location === 'undefined' ? '' : location.hash;

/**
 * The maps a place's view switched on stay on while its location is the selected one; when another
 * location is selected they are switched off again. A map that was already on is left as it was.
 */
export function syncPlaceLayers(atlasIds) {
    const manager = markerManager();
    const selected = manager?._selectedMarkerId ? manager._markers.get(manager._selectedMarkerId)?.urlId || null : null;
    if (!selected || !current || current.urlIds.has(selected)) return;
    revertPlace();
    const place = atlasIds.flatMap(id => atlasPlaces(id).map(p => [p, id])).find(([p]) => p.id === selected);
    if (place) activatePlaceState(place[0], place[1]);
}

function activatePlaceState(place, atlasId) {
    const view = place.url ? parseView(place.url, atlasId) : null;
    current = { place, urlIds: new Set([place.id]), layers: [], markerIds: [] };
    if (view?.params) applyRest(view, atlasId);
}

/** `#slug` in the address: the place of that name in the current atlas, once the map is ready. */
export function openPlaceFromHash(atlasId) {
    const slug = (startHash || location.hash).slice(1);
    if (!slug || slug.includes('/')) return;
    const place = atlasPlaces(atlasId).find(p => p.slug === slug);
    if (!place) return;
    startHash = '';
    const wait = (tries = 0) => {
        if (markerManager() && window.layerControl?._state?.groups?.length) window.map.once('idle', () => activatePlace(place, atlasId));
        else if (tries < 60) setTimeout(() => wait(tries + 1), 500);
    };
    wait();
}
