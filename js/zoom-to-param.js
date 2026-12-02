import { CameraUtils } from './map-camera-utils.js';
import { OSMApi } from './osm-url-api.js';

const PARAM = 'zoomTo';
const GRACE_MS = 1800;
const attached = new WeakSet();
let graceUntil = 0;

function queryParts(search) {
    return search.replace(/^\?/, '').split('&').filter(p => p && !p.startsWith(`${PARAM}=`));
}

function activeGroups() {
    try {
        return window.layerControl?._state?.groups || window.parent?.layerControl?._state?.groups || [];
    } catch {
        return window.layerControl?._state?.groups || [];
    }
}

function embedderLocation() {
    try {
        return window.parent.location;
    } catch {
        return window.location;
    }
}

export const ZoomToParam = {
    PARAM,

    paramFor(layerId) {
        const refs = OSMApi.refsFromLayerId(layerId);
        if (!refs) return layerId;
        const entry = activeGroups().find(g => g.id === layerId)?._originalJson;
        return OSMApi.parseShorthand(entry) ? entry : OSMApi.toShorthand(refs);
    },

    encodedParam(layerId) {
        return encodeURIComponent(this.paramFor(layerId)).replace(/%28/g, '(').replace(/%29/g, ')').replace(/%2F/g, '/').replace(/%2C/g, ',');
    },

    buildUrl(layerId, loc = embedderLocation()) {
        const params = queryParts(loc.search);
        params.push(`${PARAM}=${this.encodedParam(layerId)}`);
        return `${loc.origin}${loc.pathname}?${params.join('&')}`;
    },

    layerIdFor(param) {
        const refs = OSMApi.parseShorthand(param);
        return refs ? OSMApi.layerIdFor(refs) : param;
    },

    resolveBbox(param, registry = window.layerRegistry) {
        const layerId = this.layerIdFor(param);
        const layer = registry?.getLayer?.(layerId, null, true)
            || window.layerControl?._state?.groups?.find(g => g.id === layerId);
        if (!layer) return null;

        const own = CameraUtils.getSyncLayerBbox(layer);
        if (own) return own;

        const atlasBbox = layer._sourceAtlas && registry?.getAtlasMetadata?.(layer._sourceAtlas)?.bbox;
        return Array.isArray(atlasBbox) && atlasBbox.length === 4 ? atlasBbox : null;
    },

    hasParam() {
        return new URLSearchParams(window.location.search).has(PARAM);
    },

    removeParam() {
        if (!this.hasParam()) return;
        const params = queryParts(window.location.search);
        const query = params.length ? `?${params.join('&')}` : '';
        window.history.replaceState(window.history.state, '', `${window.location.pathname}${query}${window.location.hash}`);
    },

    markFit(map) {
        if (!attached.has(map)) {
            attached.add(map);
            map.on('movestart', (e) => {
                if (!this.hasParam()) return;
                if (e.originalEvent || Date.now() > graceUntil) this.removeParam();
            });
        }
        graceUntil = Date.now() + GRACE_MS;
    },

    setParam(map, layerId) {
        if (!map || !layerId) return;
        this.markFit(map);
        const params = queryParts(window.location.search);
        params.push(`${PARAM}=${this.encodedParam(layerId)}`);
        window.history.replaceState(window.history.state, '', `${window.location.pathname}?${params.join('&')}${window.location.hash}`);
    },

    apply(map, layerId, registry = window.layerRegistry) {
        const bbox = this.resolveBbox(layerId, registry);
        if (!map || !bbox) return false;
        this.markFit(map);
        CameraUtils.fitBounds(map, bbox, { pitch: 0, bearing: 0 });
        return true;
    }
};
