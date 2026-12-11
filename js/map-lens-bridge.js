/**
 * LensBridge - lets the magnifying lens (js/map-lens-control.js) answer for
 * the main map where the pointer is over it.
 *
 * - Feature queries: while the pointer is in the lens, a main-map
 *   queryRenderedFeatures for a point or box inside the lens is answered by
 *   the lens map at the same place on the ground, so the app's hover and
 *   click inspection (map-feature-control-iframe.js) find what the lens
 *   shows, including features too small or not drawn at the map's own zoom.
 * - Feature state: every setFeatureState / removeFeatureState on the main
 *   map is recorded and applied to the lens too, and replayed whenever the
 *   lens map (re)loads its style, so hover and selection show in the lens.
 */
import { guardFeatureQueries } from './safe-feature-query.js';

function stateKey(target) {
    return `${target.source}\u0000${target.sourceLayer || ''}\u0000${target.id}`;
}

function isOptions(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value) && !('x' in value && 'y' in value);
}

function toPoints(geometry) {
    if (geometry === undefined || isOptions(geometry)) return null;
    const pair = (p) => (Array.isArray(p) ? { x: p[0], y: p[1] } : p);
    if (Array.isArray(geometry) && geometry.length === 2 && typeof geometry[0] === 'object') return geometry.map(pair);
    const single = pair(geometry);
    return single && typeof single.x === 'number' ? [single] : null;
}

export class LensBridge {
    constructor(map) {
        this._map = map;
        this._lens = null;
        this._pointerIn = false;
        this._states = new Map();
        this._recordStates();
    }

    attach(lensMap) {
        this._lens = lensMap;
        guardFeatureQueries(lensMap);
        const canvas = lensMap.getCanvasContainer();
        canvas.addEventListener('mouseenter', () => { this._pointerIn = true; });
        canvas.addEventListener('mousemove', () => { this._pointerIn = true; });
        canvas.addEventListener('mouseleave', () => { this._pointerIn = false; });
        lensMap.on('style.load', () => this.replayStates());
        lensMap.on('sourcedata', (e) => { if (e.sourceDataType === 'metadata') this.replayStates(); });
        this._installQuery();
    }

    detach() {
        if (this._query) this._map.queryRenderedFeatures = this._query;
        this._query = null;
        this._lens = null;
        this._pointerIn = false;
    }

    replayStates() {
        const lens = this._lens;
        if (!lens) return;
        this._states.forEach(({ target, state }) => {
            if (!lens.getSource(target.source)) return;
            try {
                lens.setFeatureState(target, state);
            } catch {
                /* the lens has not loaded that source yet */
            }
        });
    }

    _recordStates() {
        const map = this._map;
        const set = map.setFeatureState.bind(map);
        const remove = map.removeFeatureState.bind(map);
        map.setFeatureState = (target, state) => {
            const result = set(target, state);
            if (target?.id !== undefined) {
                const key = stateKey(target);
                const prior = this._states.get(key);
                this._states.set(key, { target: { ...target }, state: { ...(prior?.state || {}), ...state } });
            }
            this._onLens((lens) => lens.setFeatureState(target, state), target);
            return result;
        };
        map.removeFeatureState = (target, key) => {
            const result = key === undefined ? remove(target) : remove(target, key);
            this._forget(target, key);
            this._onLens((lens) => (key === undefined ? lens.removeFeatureState(target) : lens.removeFeatureState(target, key)), target);
            return result;
        };
    }

    _forget(target, key) {
        if (!target) return;
        if (target.id === undefined) {
            this._states.forEach((entry, k) => {
                if (entry.target.source === target.source && (!target.sourceLayer || entry.target.sourceLayer === target.sourceLayer)) this._states.delete(k);
            });
            return;
        }
        const k = stateKey(target);
        const entry = this._states.get(k);
        if (!entry) return;
        if (key === undefined) this._states.delete(k);
        else delete entry.state[key];
    }

    _onLens(apply, target) {
        const lens = this._lens;
        if (!lens || !target || !lens.getSource(target.source)) return;
        try {
            apply(lens);
        } catch {
            /* replayed on the lens's next style load */
        }
    }

    _installQuery() {
        const map = this._map;
        const query = map.queryRenderedFeatures;
        this._query = query;
        map.queryRenderedFeatures = (geometry, options) => {
            const lensGeometry = this._pointerIn ? this._toLens(geometry) : null;
            if (!lensGeometry) return query(geometry, options);
            const opts = options ? { ...options } : undefined;
            if (opts?.layers) {
                opts.layers = opts.layers.filter((id) => this._lens.getLayer(id));
                if (!opts.layers.length) return [];
            }
            return this._lens.queryRenderedFeatures(lensGeometry, opts);
        };
    }

    // The main-map point or box as lens pixels, or null when any of it falls
    // outside the lens.
    _toLens(geometry) {
        const lens = this._lens;
        const points = toPoints(geometry);
        if (!lens || !points) return null;
        const { clientWidth: w, clientHeight: h } = lens.getCanvas();
        const mapped = points.map((p) => lens.project(this._map.unproject([p.x, p.y])));
        if (mapped.some((p) => p.x < 0 || p.y < 0 || p.x > w || p.y > h)) return null;
        return mapped.length === 1 ? mapped[0] : mapped;
    }
}
