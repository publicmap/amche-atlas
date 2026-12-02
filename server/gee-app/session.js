import fetch from 'node-fetch';

const UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Safari/605.1.15';
const sessions = new Map();

export function parseAppUrl(value) {
    let u;
    try { u = new URL(value); } catch { return null; }
    if (u.protocol !== 'https:' || !/^[a-z0-9-]+\.users\.earthengine\.app$/i.test(u.hostname)) return null;
    const m = u.pathname.match(/^\/view\/([\w-]+)\/?$/);
    return m ? { host: u.hostname.toLowerCase(), name: m[1], url: `https://${u.hostname.toLowerCase()}/view/${m[1]}` } : null;
}

async function getText(url) {
    const res = await fetch(url, { headers: { 'User-Agent': UA } });
    if (!res.ok) throw new Error(`${url} returned ${res.status}`);
    return res.text();
}

export function extractBootFlags(html) {
    const m = html.match(/_ee_flag_initialData\s*=\s*(\{.*?\});?\s*<\/script>/s);
    if (!m) throw new Error('Earth Engine app boot data not found');
    return JSON.parse(m[1]);
}

export async function loadSession(app, { force = false } = {}) {
    const cached = sessions.get(app.url);
    if (cached && !force && cached.expiresAt - Date.now() > 120000) return cached;
    const flags = extractBootFlags(await getText(app.url));
    const modules = JSON.parse(await getText(`https://${app.host}/javascript/${app.name}-modules.json`));
    const session = {
        app,
        token: flags.authToken,
        clientId: flags.authClientId,
        expiresAt: Date.now() + (flags.authTokenExpiresInMs || 3600000),
        expiresInSec: Math.floor((flags.authTokenExpiresInMs || 3600000) / 1000),
        ownerId: flags.ownerId,
        modules: modules.dependencies || {},
        entry: modules.path
    };
    sessions.set(app.url, session);
    return session;
}
