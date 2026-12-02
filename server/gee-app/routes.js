import fetch from 'node-fetch';
import { parseAppUrl, loadSession } from './session.js';
import { runClick } from './click.js';
import { exclusive, authenticate, runScript, describeControls, resolveLayers, cleanPalette } from './runner.js';

const MAP_ID = /^projects\/[\w-]+\/maps\/[\w-]+$/;
const describeCache = new Map();
const TTL = 20 * 60 * 1000;

function paramsFrom(query) {
    const raw = query.params;
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
}

function paletteFrom(query) {
    if (!query.palette) return null;
    try {
        return cleanPalette(JSON.parse(query.palette));
    } catch {
        return null;
    }
}

async function describeApp(app, params, palette) {
    const key = `${app.url}|${JSON.stringify(params)}|${palette || ''}`;
    const hit = describeCache.get(key);
    if (hit && Date.now() - hit.at < TTL) return hit.value;
    const value = await exclusive(async () => {
        const session = await loadSession(app, { force: true });
        await authenticate(session);
        const state = runScript(session, params, palette);
        const resolved = await resolveLayers(state, session, palette);
        return { app: app.url, controls: describeControls(state), ...resolved };
    });
    describeCache.set(key, { at: Date.now(), value });
    return value;
}

export function registerGeeAppRoutes(server) {
    server.get('/gee-app/describe', async (req, res) => {
        const app = parseAppUrl(req.query.url);
        if (!app) return res.status(400).json({ error: 'url must be an https://<user>.users.earthengine.app/view/<app> link' });
        try {
            const result = await describeApp(app, paramsFrom(req.query), paletteFrom(req.query));
            const tileBase = `${req.protocol === 'http' && req.headers['x-forwarded-proto'] ? req.headers['x-forwarded-proto'] : req.protocol}://${req.get('host')}/gee-app/tile`;
            const layers = result.layers.map(l => ({
                ...l,
                tiles: l.mapId ? `${tileBase}/{z}/{x}/{y}?app=${encodeURIComponent(app.url)}&m=${encodeURIComponent(l.mapId)}` : null
            }));
            res.set('Cache-Control', 'public, max-age=300').json({ ...result, layers });
        } catch (e) {
            console.error('[gee-app] describe failed', e);
            res.status(502).json({ error: e.message });
        }
    });

    server.get('/gee-app/click', async (req, res) => {
        const app = parseAppUrl(req.query.url);
        const lng = Number(req.query.lng);
        const lat = Number(req.query.lat);
        if (!app || !Number.isFinite(lng) || !Number.isFinite(lat)) return res.status(400).json({ error: 'url, lng and lat are required' });
        try {
            const result = await exclusive(async () => {
                const session = await loadSession(app);
                await authenticate(session);
                return runClick(runScript(session, paramsFrom(req.query)), lng, lat);
            });
            res.set('Cache-Control', 'no-store').json(result);
        } catch (e) {
            console.error('[gee-app] click failed', e);
            res.status(502).json({ error: e.message });
        }
    });

    server.get('/gee-app/tile/:z/:x/:y', async (req, res) => {
        const app = parseAppUrl(req.query.app);
        const mapId = String(req.query.m || '');
        const { z, x, y } = req.params;
        if (!app || !MAP_ID.test(mapId) || ![z, x, y].every(v => /^\d+$/.test(v))) return res.status(400).end();
        const url = `https://earthengine.googleapis.com/v1/${mapId}/tiles/${z}/${x}/${y}`;
        try {
            let session = await loadSession(app);
            let upstream = await fetch(url, { headers: { Authorization: `Bearer ${session.token}` } });
            if (upstream.status === 401 || upstream.status === 403) {
                session = await loadSession(app, { force: true });
                upstream = await fetch(url, { headers: { Authorization: `Bearer ${session.token}` } });
            }
            if (!upstream.ok) return res.status(upstream.status).end();
            res.set('Content-Type', upstream.headers.get('content-type') || 'image/png');
            res.set('Cache-Control', 'public, max-age=3600');
            res.send(Buffer.from(await upstream.arrayBuffer()));
        } catch (e) {
            res.status(502).end();
        }
    });
}
