import vm from 'node:vm';
import ee from '@google/earthengine';
import { createUi } from './widgets.js';

let queue = Promise.resolve();
export const exclusive = (fn) => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
};

const promisify = (fn) => new Promise((resolve, reject) => fn((v, err) => (err ? reject(new Error(String(err))) : resolve(v))));

export async function authenticate(session) {
    await promisify((cb) => ee.data.setAuthToken(session.clientId, 'Bearer', session.token, session.expiresInSec, [], () => cb(true), false));
    await new Promise((resolve, reject) => ee.initialize(null, null, resolve, (e) => reject(new Error(String(e)))));
}

const COLOR = /^#?[0-9a-f]{6}$/i;

export function cleanPalette(value) {
    if (!Array.isArray(value) || value.length < 2 || value.length > 12) return null;
    return value.every(c => typeof c === 'string' && COLOR.test(c)) ? value.map(c => c.replace('#', '')) : null;
}

function withPalette(palette, fn) {
    const original = ee.Image.prototype.visualize;
    ee.Image.prototype.visualize = function (vis, ...rest) {
        const hasPalette = vis && typeof vis === 'object' && vis.palette;
        const image = original.call(this, hasPalette && palette ? { ...vis, palette } : vis, ...rest);
        if (hasPalette) image.__palette = vis.palette;
        return image;
    };
    try {
        return fn();
    } finally {
        ee.Image.prototype.visualize = original;
    }
}

export function runScript(session, params = {}, palette = null) {
    return withPalette(palette, () => runScriptWith(session, params));
}

function runScriptWith(session, params) {
    const { ui, state } = createUi(ee);
    const cache = {};
    const sandbox = {
        ee, ui, print() {}, console: { log() {}, warn() {}, error() {} }, setTimeout() {},
        Export: new Proxy({}, { get: () => new Proxy({}, { get: () => () => {} }) }),
        require(path) {
            if (cache[path]) return cache[path].exports;
            const src = session.modules[path];
            if (src == null) throw new Error(`Module not found: ${path}`);
            const mod = { exports: {} };
            cache[path] = mod;
            const ctx = vm.createContext({ ...sandbox, exports: mod.exports, module: mod });
            vm.runInContext(src, ctx, { timeout: 8000 });
            return mod.exports;
        }
    };
    sandbox.Map = ui.Map();
    const entry = session.modules[session.entry];
    if (entry == null) throw new Error('App entry script not found');
    vm.runInContext(entry, vm.createContext(sandbox), { timeout: 8000 });
    applyParams(state, params);
    return state;
}

function applyParams(state, params) {
    for (const [key, value] of Object.entries(params)) {
        const needle = String(key).toLowerCase();
        const sel = /^\d+$/.test(key) ? state.selects[+key]
            : state.selects.find(s => (s.label || '').toLowerCase() === needle);
        if (!sel) throw new Error(`No control named "${key}"`);
        const item = sel.items.find(i => String(i.value) === String(value) || i.label === String(value));
        sel.setValue(item ? item.value : value);
    }
}

export function describeControls(state) {
    return state.selects.map((s, index) => ({
        index, label: s.label, value: s.value,
        items: s.items.map(i => ({ label: i.label, value: i.value }))
    }));
}

export async function resolveLayers(state, session, palette = null) {
    const map = state.maps[state.maps.length - 1];
    if (!map) throw new Error('App defines no map');
    const out = [];
    for (const [index, layer] of map.layers_.list.entries()) {
        if (!layer) continue;
        const entry = { index, name: layer.name, shown: layer.shown, opacity: layer.opacity ?? layer.visParams?.opacity ?? 1 };
        const original = layer.eeObject?.__palette || layer.visParams?.palette;
        if (original) entry.palette = [].concat(original).map(c => String(c).replace('#', ''));
        try {
            let obj = layer.eeObject;
            if (obj instanceof ee.Geometry) obj = ee.FeatureCollection([ee.Feature(obj)]);
            const { opacity, ...vis } = layer.visParams || {};
            if (palette && vis.palette) vis.palette = palette;
            const info = await promisify((cb) => obj.getMap(vis, cb));
            entry.mapId = info.mapid;
        } catch (e) {
            entry.error = e.message;
        }
        out.push(entry);
    }
    return { layers: out, view: map.view && { center: map.view.center, zoom: map.view.zoom } };
}
