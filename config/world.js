/**
 * ============================================================================
 * World Atlas - Layer data functions and inspection handlers
 * ============================================================================
 *
 * See layer-handlers.template.js for handler documentation and
 * docs/API.md ("js" layer type) for data function documentation.
 * ============================================================================
 */

// The geosearch API rejects bounding boxes larger than ~0.15° on a side and
// returns at most 500 articles per box.
const WIKIPEDIA_TILE_DEGREES = 0.15;
const WIKIPEDIA_MIN_TILE_DEGREES = 0.01;
const WIKIPEDIA_LIMIT = 500;
const WIKIPEDIA_CONCURRENCY = 5;

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export const dataFunctions = {

    /**
     * Geotagged Wikipedia articles in the current map view
     * Uses the Wikipedia geosearch API at `url`, which returns each article's
     * own primary coordinates. Called with the viewport `bbox` by a
     * `viewport: true` layer; the bbox is split into tiles the API accepts,
     * and a tile that hits the 500 result cap is split into quarters so dense
     * areas aren't cached with articles missing.
     *
     * Used for: Wikipedia Articles layer (id: "wikipedia")
     */
    wikipedia: async ({ url, bbox, signal, zoom = 11 }) => {
        if (zoom < 11) return fetchWikipediaOverview({ url, bbox, signal, zoom });
        const [west, south, east, north] = bbox;
        const tiles = [];
        for (let s = south; s < north; s += WIKIPEDIA_TILE_DEGREES) {
            for (let w = west; w < east; w += WIKIPEDIA_TILE_DEGREES) {
                tiles.push([w, s, Math.min(w + WIKIPEDIA_TILE_DEGREES, east), Math.min(s + WIKIPEDIA_TILE_DEGREES, north)]);
            }
        }

        const fetchTile = async ([w, s, e, n]) => {
            const params = new URLSearchParams({
                action: 'query', list: 'geosearch', gsbbox: `${n}|${w}|${s}|${e}`, gslimit: WIKIPEDIA_LIMIT, format: 'json', origin: '*'
            });
            const response = await fetch(`${url}?${params}`, { signal });
            const data = response.ok ? await response.json() : null;
            if (!data?.query) {
                // Fail the whole view so the loader doesn't cache a partial area.
                const error = new Error(`Wikipedia geosearch failed: ${data?.error?.info || response.status}`);
                if (response.status === 429) {
                    error.isRateLimit = true;
                    error.status = 429;
                    error.retryAfterMs = 10000;
                }
                throw error;
            }

            const articles = data.query.geosearch;
            if (articles.length < WIKIPEDIA_LIMIT || e - w <= WIKIPEDIA_MIN_TILE_DEGREES) return articles;

            const midLon = (w + e) / 2;
            const midLat = (s + n) / 2;
            const quarters = await Promise.all([
                [w, s, midLon, midLat], [midLon, s, e, midLat],
                [w, midLat, midLon, n], [midLon, midLat, e, n]
            ].map(fetchTile));
            return quarters.flat();
        };

        const features = new Map();
        for (let i = 0; i < tiles.length; i += WIKIPEDIA_CONCURRENCY) {
            const results = await Promise.all(tiles.slice(i, i + WIKIPEDIA_CONCURRENCY).map(fetchTile));
            for (const { pageid, title, lat, lon } of results.flat()) {
                features.set(pageid, {
                    type: 'Feature',
                    id: pageid,
                    geometry: { type: 'Point', coordinates: [lon, lat] },
                    properties: { title }
                });
            }
        }

        return { type: 'FeatureCollection', features: Array.from(features.values()) };
    }

};

async function fetchWikipediaOverview({ url, bbox, signal, zoom }) {
    const [west, south, east, north] = bbox;
    const width = Math.min(360, east - west);
    const limit = zoom < 5 ? 125 : zoom < 8 ? 250 : 350;
    const cells = [];
    for (let row = 0; row < 2; row++) {
        for (let col = 0; col < 2; col++) {
            cells.push([
                west + width * col / 2, south + (north - south) * row / 2,
                west + width * (col + 1) / 2, south + (north - south) * (row + 1) / 2
            ]);
        }
    }
    const features = new Map();
    const fetchCell = async ([w, s, e, n]) => {
        const lat = (s + n) / 2;
        const lon = ((w + e) / 2 + 540) % 360 - 180;
        const radians = (degrees) => degrees * Math.PI / 180;
        const angularDistance = (cornerLat) => Math.acos(Math.max(-1, Math.min(1,
            Math.sin(radians(lat)) * Math.sin(radians(cornerLat))
            + Math.cos(radians(lat)) * Math.cos(radians(cornerLat)) * Math.cos(radians((e - w) / 2))
        )));
        const radius = Math.max(1, Math.ceil(6371 * Math.max(angularDistance(s), angularDistance(n)) * 1.01));
        const params = new URLSearchParams({
            action: 'query', generator: 'search', gsrsearch: `nearcoord:${radius}km,${lat},${lon}`,
            gsrnamespace: 0, gsrlimit: limit, prop: 'coordinates', coprimary: 'primary', colimit: 'max',
            format: 'json', origin: '*'
        });
        const response = await fetch(`${url}?${params}`, { signal });
        const data = response.ok ? await response.json() : null;
        if (!data || data.error || data.warnings?.search) {
            const error = new Error(`Wikipedia overview failed: ${data?.error?.info || data?.warnings?.search?.['*'] || response.status}`);
            if (response.status === 429) {
                error.isRateLimit = true;
                error.status = 429;
                error.retryAfterMs = 10000;
            }
            throw error;
        }
        return Object.values(data.query?.pages || {}).flatMap(({ pageid, title, coordinates }) => {
            const coordinate = coordinates?.[0];
            if (!coordinate) return [];
            const wrappedLon = w + ((coordinate.lon - w) % 360 + 360) % 360;
            if (coordinate.lat < s || coordinate.lat > n || wrappedLon < w || wrappedLon > e) return [];
            return [{
                type: 'Feature', id: pageid,
                geometry: { type: 'Point', coordinates: [coordinate.lon, coordinate.lat] },
                properties: { title }
            }];
        });
    };
    for (let i = 0; i < cells.length; i += 2) {
        const results = await Promise.all(cells.slice(i, i + 2).map(fetchCell));
        for (const feature of results.flat()) features.set(feature.id, feature);
    }
    return { type: 'FeatureCollection', features: Array.from(features.values()) };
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
        const pageUrl = `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;
        const link = `<a href="${pageUrl}" target="_blank" rel="noopener" style="color:#60a5fa;">Read on Wikipedia</a>`;

        const response = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
        if (!response.ok) return link;

        const page = await response.json();
        const thumbnail = page.thumbnail?.source
            ? `<img src="${escapeHtml(page.thumbnail.source)}" alt="" style="float:right;max-width:80px;margin:0 0 6px 8px;border-radius:4px;">`
            : '';

        return `
            <div style="overflow:hidden;color:#e5e7eb;">
                ${thumbnail}
                <p style="margin:0 0 6px;">${escapeHtml(page.extract || '')}</p>
                ${link}
            </div>
        `;
    },

};
