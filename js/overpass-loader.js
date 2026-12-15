/**
 * Fetches OSM data from an Overpass API endpoint, converts the response to
 * GeoJSON via osmtogeojson, and emits merged FeatureCollections through the
 * `onData` callback. One loader instance per `overpass` layer group.
 *
 * Viewport behavior: refetches on map moveend (debounced). A bbox-containment
 * cache skips the network call when the current viewport is already inside a
 * previously-fetched (buffered) bbox.
 *
 * Also drives `js` layers with `viewport: true`: pass `fetchFeatures(bbox,
 * signal, zoom)` to replace the Overpass request with the layer's data function.
 *
 * Endpoint failover: the main overpass-api.de instance often returns 504 under
 * load, so requests fall through to a CORS-enabled mirror and stick to
 * whichever endpoint answered last.
 */

import osmtogeojson from 'https://cdn.jsdelivr.net/npm/osmtogeojson@3.0.0-beta.5/+esm';
import { OSMApi } from './osm-url-api.js';
import { sampleViewportPoints } from './viewport-point-sampler.js';

const DEFAULT_ENDPOINT = 'https://overpass-api.de/api/interpreter';

// Tried in order when the current endpoint is unreachable or returns an
// overloaded/timeout status. The main instance regularly 504s under load.
const FALLBACK_ENDPOINTS = [
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'
];

const FAILOVER_STATUSES = new Set([429, 500, 502, 503, 504]);

export class OverpassLoader {
    constructor({ map, groupId, config, onData, onError, onZoomGate, fetchFeatures }) {
        this._map = map;
        this._fetchFeatures = fetchFeatures;
        this._groupId = groupId;
        this._config = config;
        this._onData = onData;
        this._onError = onError || ((err) => console.error(`Overpass layer ${groupId}:`, err));
        this._onZoomGate = onZoomGate;

        this._endpoints = resolveEndpoints(config);
        this._endpointIndex = 0;
        this._minzoom = config.minzoom ?? 0;
        this._bboxBuffer = config.bboxBuffer ?? 1.5;
        this._timeout = config.timeout ?? 25;
        this._maxFeatures = config.maxFeatures ?? 5000;
        this._debounceMs = config.debounce ?? 750;

        this._fetchedBboxes = [];
        this._features = new Map();
        this._zoomCaches = new Map();
        this._zoomLevel = null;
        this._publishedFeatures = [];
        this._publishedZoom = null;
        this._abortController = null;
        this._debounceTimer = null;
        this._enabled = false;
        this._inflight = false;
        this._rateLimitedUntil = 0;
        this._belowMinZoom = false;

        this._handleMoveEnd = this._handleMoveEnd.bind(this);
        this._handleIdle = this._handleIdle.bind(this);
    }

    start() {
        if (this._enabled) return;
        this._enabled = true;
        this._map.on('moveend', this._handleMoveEnd);
        this._map.on('idle', this._handleIdle);
        this._scheduleFetch(0);
    }

    stop() {
        if (!this._enabled) return;
        this._enabled = false;
        this._map.off('moveend', this._handleMoveEnd);
        this._map.off('idle', this._handleIdle);
        if (this._debounceTimer) {
            clearTimeout(this._debounceTimer);
            this._debounceTimer = null;
        }
        if (this._abortController) {
            this._abortController.abort();
            this._abortController = null;
        }
        this._setBelowMinZoom(false);
    }

    // Bypasses the minzoom gate for an explicit, user-triggered load (e.g.
    // clicking "Refresh Data" on the zoom-gate message). `ignoreCache` also
    // re-queries a viewport that's already covered - true for a real refresh,
    // false for callers that only want to guarantee the layer has data (see
    // MapboxAPI.refreshOverpassLayer). Returns a promise that settles once the
    // fetch finishes (success or error - _maybeFetch handles its own errors
    // internally, so this never rejects), so the caller can show/clear a
    // loading indicator.
    refreshNow({ ignoreCache = true } = {}) {
        if (!this._enabled) return Promise.resolve();
        if (this._debounceTimer) {
            clearTimeout(this._debounceTimer);
            this._debounceTimer = null;
        }
        return this._maybeFetch({ ignoreMinZoom: true, ignoreCache });
    }

    // Whether the current viewport falls outside everything fetched so far, so
    // callers can skip a no-op refresh (and its loading indicator).
    needsFetch() {
        if (!this._enabled) return false;
        const viewBbox = this._getViewportBbox();
        return !this._fetchedBboxes.some(b => containsBbox(b, viewBbox));
    }

    // Snapshot of everything fetched so far. A loader re-created for the same
    // query (the creator re-adds its draft layer on every style tweak) resumes
    // from this instead of re-querying Overpass for data it already had.
    getCache() {
        return {
            query: this._config.query,
            features: Array.from(this._features.values()),
            bboxes: this._fetchedBboxes.slice()
        };
    }

    // Rehydrates from getCache(). Rejects a snapshot taken under a different
    // query, whose features would be wrong for this layer.
    restore(cache) {
        if (!cache || !cache.bboxes?.length || cache.query !== this._config.query) return false;
        for (const f of cache.features) this._features.set(String(f.id), f);
        this._fetchedBboxes = cache.bboxes.slice();
        this._emit();
        return true;
    }

    destroy() {
        this.stop();
        this._features.clear();
        this._fetchedBboxes = [];
        this._zoomCaches.clear();
        this._zoomLevel = null;
        this._publishedFeatures = [];
        this._publishedZoom = null;
    }

    _handleMoveEnd() {
        if (!this._enabled) return;
        this._scheduleFetch(this._debounceMs);
    }

    _handleIdle() {
        if (!this._enabled || this._inflight || this._debounceTimer) return;
        if (Date.now() < this._rateLimitedUntil || this._map.getZoom() < this._minzoom) return;
        if (this.needsFetch()) this._scheduleFetch(this._debounceMs);
    }

    _switchZoomLevel(zoom) {
        const levels = this._config.viewportZoomLevels;
        if (!levels?.length) return;
        const level = levels.reduce((current, value) => zoom >= value ? value : current, levels[0]);
        if (level === this._zoomLevel) return;
        if (this._zoomLevel === null) {
            this._zoomLevel = level;
            this._zoomCaches.set(level, { features: this._features, bboxes: this._fetchedBboxes });
            return;
        }
        if (this._abortController) this._abortController.abort();
        const zoomingIn = level > this._zoomLevel;
        this._zoomLevel = level;
        if (!this._zoomCaches.has(level)) {
            this._zoomCaches.set(level, { features: new Map(), bboxes: [] });
        }
        const cache = this._zoomCaches.get(level);
        if (zoomingIn && this._config.viewportSampling) {
            for (const feature of this._publishedFeatures) {
                if (!cache.features.has(String(feature.id))) cache.features.set(String(feature.id), feature);
            }
        }
        this._features = cache.features;
        this._fetchedBboxes = cache.bboxes;
        if (this._features.size) this._emit();
    }

    _scheduleFetch(delay) {
        if (this._debounceTimer) clearTimeout(this._debounceTimer);
        this._debounceTimer = setTimeout(() => {
            this._debounceTimer = null;
            this._maybeFetch();
        }, delay);
    }

    async _maybeFetch({ ignoreMinZoom = false, ignoreCache = false } = {}) {
        if (!this._enabled) return;

        const zoom = this._map.getZoom();
        const belowMinZoom = zoom < this._minzoom;
        this._setBelowMinZoom(belowMinZoom);
        if (belowMinZoom && !ignoreMinZoom) return;

        this._switchZoomLevel(zoom);

        if (Date.now() < this._rateLimitedUntil) return;

        const viewBbox = this._getViewportBbox();
        if (!ignoreCache && this._fetchedBboxes.some(b => containsBbox(b, viewBbox))) {
            if (this._config.viewportSampling) this._emit();
            return;
        }

        const fetchBbox = expandBbox(viewBbox, this._bboxBuffer);

        if (this._abortController) this._abortController.abort();
        const controller = new AbortController();
        this._abortController = controller;
        this._inflight = true;

        try {
            const signal = controller.signal;
            let features = this._fetchFeatures
                ? await this._fetchFeatures(fetchBbox, signal, zoom)
                : osmtogeojson(await this._fetch(this._buildQuery(fetchBbox), signal)).features || [];
            if (signal.aborted || !this._enabled) return;
            if (features.length > this._maxFeatures) {
                console.warn(`Overpass layer ${this._groupId}: ${features.length} features exceeds maxFeatures=${this._maxFeatures}, truncating`);
                features = features.slice(0, this._maxFeatures);
            }

            for (const f of features) {
                if (f.id == null) continue;
                // $-prefixed, like $row/$table/$sheet elsewhere - a synthetic
                // field, not real OSM data - linking each feature back to its
                // own OSM API object (works for relation members too, not
                // just the queried element type).
                const ref = this._fetchFeatures ? null : OSMApi.extractRef(f.id);
                if (ref) {
                    f.properties = f.properties || {};
                    f.properties.$url = OSMApi.osmUrlToObject(ref.type, ref.id);
                }
                this._features.set(String(f.id), f);
            }
            this._fetchedBboxes.push(fetchBbox);

            this._emit();
        } catch (err) {
            if (err.name === 'AbortError') return;
            if (err.isRateLimit) {
                this._rateLimitedUntil = Date.now() + err.retryAfterMs;
                console.warn(`Overpass layer ${this._groupId}: rate limited (HTTP ${err.status}), backing off ${Math.round(err.retryAfterMs / 1000)}s`);
                return;
            }
            this._onError(err);
        } finally {
            if (this._abortController === controller) {
                this._inflight = false;
                this._abortController = null;
            }
        }
    }

    _emit() {
        let features = Array.from(this._features.values());
        const sampling = this._config.viewportSampling;
        const zoom = this._map.getZoom();
        if (sampling && zoom < sampling.maxzoom) {
            features = sampleViewportPoints(features, this._map, {
                ...sampling,
                previousIds: new Set(this._publishedFeatures.map(feature => String(feature.id))),
                preservePrevious: this._publishedZoom !== null && zoom >= this._publishedZoom
            });
        }
        this._publishedFeatures = features;
        this._publishedZoom = zoom;
        const merged = { type: 'FeatureCollection', features };
        this._onData(merged, OSMApi.mergeStyleForGeometryTypes(merged, this._config.style));
    }

    _setBelowMinZoom(belowMinZoom) {
        if (belowMinZoom === this._belowMinZoom) return;
        this._belowMinZoom = belowMinZoom;
        this._onZoomGate?.(belowMinZoom);
    }

    _getViewportBbox() {
        const b = this._map.getBounds();
        return [
            Math.max(-180, b.getWest()), Math.max(-90, b.getSouth()),
            Math.min(180, b.getEast()), Math.min(90, b.getNorth())
        ];
    }

    _buildQuery(bbox) {
        let query = (this._config.query || '').trim();
        if (!query) return '';

        // Only inject [out:json][timeout:N]; if the query has no [out:...]
        // setting block at all. Overpass-turbo wizard queries start with a
        // /* ... */ comment, so checking only the leading character would
        // double-inject and produce malformed QL.
        if (!/\[\s*out\s*:/i.test(query)) {
            query = `[out:json][timeout:${this._timeout}];${query}`;
        }

        const [w, s, e, n] = bbox;
        const center = this._map.getCenter();
        const zoom = this._map.getZoom();

        return query
            .replace(/\{\{\s*bbox\s*\}\}/g, `${s},${w},${n},${e}`)
            .replace(/\{\{\s*center\s*\}\}/g, `${center.lat},${center.lng}`)
            .replace(/\{\{\s*zoom\s*\}\}/g, zoom.toFixed(2));
    }

    // Walks the endpoint list starting from the last one that worked, so a
    // healthy mirror stays sticky instead of retrying a dead primary on every
    // pan. Only when every endpoint fails does the error reach the caller -
    // a rate-limit/timeout error then triggers the backoff in _maybeFetch.
    async _fetch(query, signal) {
        const body = 'data=' + encodeURIComponent(query);
        let lastError = null;

        for (let attempt = 0; attempt < this._endpoints.length; attempt++) {
            const index = (this._endpointIndex + attempt) % this._endpoints.length;
            const endpoint = this._endpoints[index];
            let response;

            try {
                response = await fetch(endpoint, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                    body,
                    signal
                });
            } catch (err) {
                if (err.name === 'AbortError') throw err;
                lastError = err;
                this._logFailover(endpoint, err.message);
                continue;
            }

            if (response.ok) {
                this._endpointIndex = index;
                return response.json();
            }

            lastError = httpError(response);
            if (!FAILOVER_STATUSES.has(response.status)) throw lastError;
            this._logFailover(endpoint, `HTTP ${response.status}`);
        }

        throw lastError || new Error('Overpass: no endpoints configured');
    }

    _logFailover(endpoint, reason) {
        console.warn(`Overpass layer ${this._groupId}: ${endpoint} failed (${reason}), trying next endpoint`);
    }
}

function resolveEndpoints(config) {
    if (Array.isArray(config.endpoints) && config.endpoints.length) return config.endpoints.slice();
    const primary = config.endpoint || DEFAULT_ENDPOINT;
    return [primary, ...FALLBACK_ENDPOINTS.filter(e => e !== primary)];
}

function httpError(response) {
    const err = new Error(`Overpass HTTP ${response.status} ${response.statusText}`);
    err.status = response.status;
    if (response.status === 429 || response.status === 504) {
        const retryAfter = parseInt(response.headers.get('Retry-After'), 10);
        err.isRateLimit = true;
        err.retryAfterMs = Number.isFinite(retryAfter) ? retryAfter * 1000 : 10000;
    }
    return err;
}

function containsBbox(outer, inner) {
    return outer[0] <= inner[0]
        && outer[1] <= inner[1]
        && outer[2] >= inner[2]
        && outer[3] >= inner[3];
}

function expandBbox(bbox, factor) {
    const [w, s, e, n] = bbox;
    const dx = (e - w) * (factor - 1) / 2;
    const dy = (n - s) * (factor - 1) / 2;
    return [
        Math.max(-180, w - dx),
        Math.max(-90, s - dy),
        Math.min(180, e + dx),
        Math.min(90, n + dy)
    ];
}
