const GEE_APP_SERVER = 'https://amche-atlas-production.up.railway.app';
const TTL = 20 * 60 * 1000;
const resolved = new Map();

export function isGeeAppUrl(value) {
    try {
        const u = new URL(value);
        return u.protocol === 'https:' && /\.users\.earthengine\.app$/i.test(u.hostname) && /^\/view\/[\w-]+\/?$/.test(u.pathname);
    } catch {
        return false;
    }
}

export function geeAppDescribeUrl(config) {
    const q = new URLSearchParams({ url: config.url });
    if (config.params && Object.keys(config.params).length) q.set('params', JSON.stringify(config.params));
    if (Array.isArray(config.palette) && config.palette.length > 1) q.set('palette', JSON.stringify(config.palette));
    return `${GEE_APP_SERVER}/gee-app/describe?${q}`;
}

function pickLayer(layers, wanted) {
    const usable = layers.filter(l => l.tiles && l.shown);
    if (wanted == null) return usable[0];
    if (typeof wanted === 'number' || /^\d+$/.test(String(wanted))) return layers.find(l => l.index === Number(wanted) && l.tiles);
    return usable.find(l => l.name.toLowerCase() === String(wanted).toLowerCase());
}

export async function resolveGeeApp(config) {
    const key = geeAppDescribeUrl(config) + '|' + (config.layer ?? '');
    const hit = resolved.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.value;
    const response = await fetch(geeAppDescribeUrl(config));
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Earth Engine app failed (${response.status})`);
    const layer = pickLayer(data.layers, config.layer);
    if (!layer) throw new Error('The Earth Engine app has no matching map layer');
    const value = { url: layer.tiles, name: layer.name, opacity: layer.opacity, palette: layer.palette, controls: data.controls, view: data.view };
    resolved.set(key, { at: Date.now(), value });
    return value;
}

export async function inspectGeeApp(config, lngLat) {
    const q = new URLSearchParams({ url: config.url, lng: lngLat.lng, lat: lngLat.lat });
    if (config.params && Object.keys(config.params).length) q.set('params', JSON.stringify(config.params));
    const response = await fetch(`${GEE_APP_SERVER}/gee-app/click?${q}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || `Earth Engine app failed (${response.status})`);
    return data.blocks || [];
}
