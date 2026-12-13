/**
 * ============================================================================
 * World Atlas - Layer data functions and inspection handlers
 * ============================================================================
 *
 * See layer-handlers.template.js for handler documentation and
 * docs/API.md ("js" layer type) for data function documentation.
 * ============================================================================
 */

const DEFAULT_SEARCH_BANDS = [{ minzoom: 0, grid: 1, limit: 500 }];
const SEARCH_CONCURRENCY = 2;
const MAX_SEARCH_LIMIT = 500;

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const dataFunctions = {

    /**
     * Notable geotagged Wikipedia articles in the current map view
     * Called with the viewport `bbox` by a `viewport: true` layer. The bbox is
     * split into a `grid` x `grid` set of regions; each region is one CirrusSearch
     * `nearcoord:` query ranked by relevance, optionally limited to articles using
     * one of the band's infobox `templates`. Bands come from the layer's `search`
     * config and are chosen by zoom.
     *
     * Used for: Wikipedia Articles layer (id: "wikipedia")
     */
    wikipedia: async ({ url, bbox, signal, zoom = 11, config = {} }) => {
        const bands = config.search?.length ? config.search : DEFAULT_SEARCH_BANDS;
        const band = bands.reduce((current, candidate) => zoom >= (candidate.minzoom ?? 0) ? candidate : current, bands[0]);
        const cells = gridCells(bbox, band.grid ?? 1);
        const features = new Map();
        for (let i = 0; i < cells.length; i += SEARCH_CONCURRENCY) {
            const results = await Promise.all(cells.slice(i, i + SEARCH_CONCURRENCY)
                .map((cell) => searchCell({ url, cell, signal, band })));
            for (const feature of results.flat()) features.set(feature.id, feature);
        }
        return { type: 'FeatureCollection', features: Array.from(features.values()) };
    }

};

function gridCells([west, south, east, north], grid) {
    const width = Math.min(360, east - west);
    const height = north - south;
    const cells = [];
    for (let row = 0; row < grid; row++) {
        for (let col = 0; col < grid; col++) {
            cells.push([
                west + width * col / grid, south + height * row / grid,
                west + width * (col + 1) / grid, south + height * (row + 1) / grid
            ]);
        }
    }
    return cells;
}

function searchRadiusKm([w, s, e, n], lat) {
    const radians = (degrees) => degrees * Math.PI / 180;
    const angularDistance = (cornerLat) => Math.acos(Math.max(-1, Math.min(1,
        Math.sin(radians(lat)) * Math.sin(radians(cornerLat))
        + Math.cos(radians(lat)) * Math.cos(radians(cornerLat)) * Math.cos(radians((e - w) / 2))
    )));
    return Math.max(1, Math.ceil(6371 * Math.max(angularDistance(s), angularDistance(n)) * 1.01));
}

async function searchCell({ url, cell, signal, band }) {
    const [w, s, e, n] = cell;
    const lat = (s + n) / 2;
    const lon = ((w + e) / 2 + 540) % 360 - 180;
    const templates = band.templates?.length ? ` hastemplate:"${band.templates.join('|')}"` : '';
    const params = new URLSearchParams({
        action: 'query', generator: 'search',
        gsrsearch: `nearcoord:${searchRadiusKm(cell, lat)}km,${lat},${lon}${templates}`,
        gsrnamespace: 0, gsrlimit: Math.min(MAX_SEARCH_LIMIT, band.limit ?? MAX_SEARCH_LIMIT),
        prop: 'coordinates', coprimary: 'primary', colimit: 'max',
        format: 'json', origin: '*'
    });
    const response = await fetch(`${url}?${params}`, { signal });
    const data = response.ok ? await response.json() : null;
    if (!data || data.error || data.warnings?.search) {
        const error = new Error(`Wikipedia search failed: ${data?.error?.info || data?.warnings?.search?.['*'] || response.status}`);
        if (response.status === 429) {
            error.isRateLimit = true;
            error.status = 429;
            error.retryAfterMs = 10000;
        }
        throw error;
    }
    return Object.values(data.query?.pages || {}).flatMap(({ pageid, title, coordinates, index }) => {
        const coordinate = coordinates?.[0];
        if (!coordinate) return [];
        const wrappedLon = w + ((coordinate.lon - w) % 360 + 360) % 360;
        if (coordinate.lat < s || coordinate.lat > n || wrappedLon < w || wrappedLon > e) return [];
        return [{
            type: 'Feature', id: pageid,
            geometry: { type: 'Point', coordinates: [coordinate.lon, coordinate.lat] },
            properties: { title, rank: index ?? MAX_SEARCH_LIMIT }
        }];
    });
}

export const handlers = {

    /**
     * Wikipedia article summary
     * Fetches the lead extract and thumbnail from the Wikipedia REST API.
     *
     * Used for: Wikipedia Articles layer (id: "wikipedia")
     * Properties needed: title
     */
    wikipediaSummary: async ({ feature }) => {
        const title = feature.properties.title;
        const pageUrl = wikipediaUrl(title);
        const link = `<a href="${pageUrl}" target="_blank" rel="noopener" style="color:#60a5fa;">Read on Wikipedia</a>`;

        const [page, categories] = await Promise.all([
            fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`),
            fetchCategories(title)
        ]);
        if (!page && !categories.length) return link;

        const thumbnail = page?.thumbnail?.source
            ? `<img src="${escapeHtml(page.thumbnail.source)}" alt="" style="float:right;max-width:80px;margin:0 0 6px 8px;border-radius:4px;">`
            : '';

        return `
            <div style="overflow:hidden;color:#e5e7eb;">
                ${thumbnail}
                ${renderCategories(categories)}
                <p style="margin:0 0 6px;">${escapeHtml(page?.extract || '')}</p>
                ${link}
            </div>
        `;
    },

};

function wikipediaUrl(title) {
    return `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
}

async function fetchJson(url) {
    try {
        const response = await fetch(url);
        return response.ok ? await response.json() : null;
    } catch {
        return null;
    }
}

async function fetchCategories(title) {
    const params = new URLSearchParams({
        action: 'parse', page: title, prop: 'categories', redirects: 1,
        format: 'json', formatversion: 2, origin: '*'
    });
    const data = await fetchJson(`https://en.wikipedia.org/w/api.php?${params}`);
    return (data?.parse?.categories || [])
        .filter((category) => !category.hidden)
        .map((category) => category.category.replace(/_/g, ' '));
}

function renderCategories(categories) {
    if (!categories.length) return '';
    const categoryLink = (name) => `<a href="${wikipediaUrl(`Category:${name}`)}" target="_blank" rel="noopener" style="color:#9ca3af;">${escapeHtml(name)}</a>`;
    const subtitle = `<span style="font-style:italic;">${categoryLink(categories[0])}</span>`;
    if (categories.length === 1) return `<div style="margin:0 0 6px;font-size:0.85em;">${subtitle}</div>`;
    return `
        <details style="margin:0 0 6px;font-size:0.85em;">
            <summary style="list-style:none;cursor:pointer;">${subtitle} <span title="Show all ${categories.length} categories" style="color:#60a5fa;">…</span></summary>
            <ul style="margin:4px 0 0;padding-left:16px;list-style:disc;">
                ${categories.slice(1).map((name) => `<li>${categoryLink(name)}</li>`).join('')}
            </ul>
        </details>
    `;
}
