import { bboxInView, layerBbox, parseBbox, pointInView, viewBbox } from '../console/find-scope.js';

let inView = true;

/**
 * Whether the footer's search is limited to the map's view (its Current Map View filter, on to start
 * with) - off, it finds all it can. Changing it fires `footer-scope-changed`.
 */
export const searchScope = {
    get inView() {
        return inView;
    },
    set(on) {
        if (inView === !!on) return;
        inView = !!on;
        window.dispatchEvent(new CustomEvent('footer-scope-changed', { detail: { inView } }));
    }
};

export const layerInView = (layer) => bboxInView(layerBbox(layer));
export const layerInScope = (layer) => !inView || layerInView(layer);
export const pointInScope = (lngLat) => !inView || !lngLat || pointInView(lngLat);

export function atlasInScope(atlasId) {
    const meta = window.layerRegistry?.getAtlasMetadata(atlasId);
    return !inView || bboxInView(parseBbox(meta?.bbox) || parseBbox(meta?.bounds));
}

/** The view as a "west,south,east,north" box for a geocoder, while the search is limited to it. */
export function scopeBbox() {
    const view = inView ? viewBbox() : null;
    return view ? view.map(n => n.toFixed(5)).join(',') : undefined;
}
