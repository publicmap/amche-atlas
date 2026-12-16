/**
 * The World atlas "wikipedia" layer: its source - notable geotagged articles in
 * the map view, fetched per view - and its article preview: summary, categories
 * and an on-demand Wikidata panel.
 */

const SEARCH_CONCURRENCY = 2;
const MAX_SEARCH_LIMIT = 500;

const PLACE_TEMPLATES = ['Infobox settlement', 'Infobox mountain', 'Infobox protected area', 'Infobox river',
    'Infobox islands', 'Infobox body of water', 'Infobox airport'];
const LANDMARK_TEMPLATES = ['Infobox historic site', 'Infobox religious building', 'Infobox Hindu temple',
    'Infobox museum', 'Infobox building', 'Infobox university', 'Infobox stadium'];

/**
 * Wikipedia search bands by zoom: the band with the highest `minzoom` not above
 * the map's zoom applies. Each splits the view into `grid` x `grid` regions, one
 * search per region returning at most `limit` articles, limited to articles using
 * one of its infobox `templates` when given. Each band is also its own cache in
 * the viewport loader, so zooming in fetches detail rather than reusing the overview.
 */
const SEARCH_BANDS = [
    { minzoom: 0, grid: 2, limit: 125, templates: ['Infobox country', 'Infobox settlement'] },
    { minzoom: 5, grid: 2, limit: 250, templates: PLACE_TEMPLATES },
    { minzoom: 8, grid: 2, limit: 350, templates: [...PLACE_TEMPLATES, ...LANDMARK_TEMPLATES] },
    { minzoom: 11, grid: 1, limit: 500 },
    { minzoom: 13, grid: 1, limit: 500 },
    { minzoom: 15, grid: 1, limit: 500 }
];

/**
 * Notable geotagged Wikipedia articles in the current map view
 * Called with the viewport `bbox` (see `wikipedia.viewport` below), one CirrusSearch
 * `nearcoord:` query per region of the zoom's search band, ranked by relevance.
 * A layer's `search` array replaces SEARCH_BANDS.
 *
 * Used for: Wikipedia Articles layer (id: "wikipedia")
 */
export async function wikipedia({ url, bbox, signal, zoom = 11, config = {} }) {
    const bands = config.search?.length ? config.search : SEARCH_BANDS;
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

/**
 * Makes the layer a viewport layer, fetched per map view: the viewport loader's
 * options (see docs/API.md "js" layer type), which the layer's own config overrides.
 */
wikipedia.viewport = {
    viewportZoomLevels: SEARCH_BANDS.map((band) => band.minzoom),
    viewportSampling: { spacing: 60, maxFeatures: 500, maxzoom: 11, priority: 'rank' },
    bboxBuffer: 1.2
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

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export async function renderWikipediaSummary(title) {
    const pageUrl = wikipediaUrl(title);
    const [page, categories] = await Promise.all([
        fetchJson(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`),
        fetchCategories(title)
    ]);
    const link = renderReadMore(pageUrl);
    if (!page && !categories.length) return link;
    const wikidataId = /^Q\d+$/.test(page?.wikibase_item || '') ? page.wikibase_item : null;
    const collapsed = wikidataId || categories.length > 1;

    return `
        <div data-wikipedia-preview${collapsed ? ' data-collapsed' : ''}${wikidataId ? ` data-wikidata-qid="${wikidataId}"` : ''} style="color:#e5e7eb;">
            <div data-wikidata-panel hidden style="margin:0 0 6px;"></div>
            ${renderCategories(categories, wikidataId)}
            <div style="overflow:hidden;">
                ${renderThumbnail(page, pageUrl)}
                <p style="margin:0 0 6px;">${escapeHtml(page?.extract || '')}</p>
            </div>
            ${link}
        </div>
    `;
}

function mediaFileName(source) {
    try {
        const segments = new URL(source).pathname.split('/');
        const thumbIndex = segments.indexOf('thumb');
        return thumbIndex >= 0 ? segments[thumbIndex + 3] : segments.at(-1);
    } catch {
        return null;
    }
}

function renderThumbnail(page, pageUrl) {
    const source = page?.thumbnail?.source;
    if (!source) return '';
    const image = `<img src="${escapeHtml(source)}" alt="" style="max-width:80px;border-radius:4px;display:block;">`;
    const file = mediaFileName(page.originalimage?.source || source);
    const style = 'float:right;margin:0 0 6px 8px;';
    return file
        ? `<a href="${escapeHtml(`${pageUrl}#/media/File:${file}`)}" target="_blank" rel="noopener" title="View image on Wikipedia" style="${style}">${image}</a>`
        : `<div style="${style}">${image}</div>`;
}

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

const BADGE_STYLE = 'padding:1px 7px;border-radius:9999px;font-size:0.75em;line-height:1.5;white-space:nowrap;max-width:100%;overflow:hidden;text-overflow:ellipsis;';
const LOGO_STYLE = 'height:1em;width:auto;display:inline-block;vertical-align:-0.15em;';

function renderCategories(categories, wikidataId) {
    const more = Math.max(categories.length - 1, 0);
    if (!categories.length && !wikidataId) return '';
    const expandTitle = `Show ${[more && `all ${categories.length} categories`, wikidataId && `Wikidata item ${wikidataId}`].filter(Boolean).join(' and ')}`;
    const collapsible = more || wikidataId;
    const badge = (name, index) => `<a href="${wikipediaUrl(`Category:${name}`)}" target="_blank" rel="noopener" title="${escapeHtml(index || !collapsible ? name : expandTitle)}"${index ? ' data-category-extra hidden' : ''}
        style="${BADGE_STYLE}background:#374151;color:#e5e7eb;text-decoration:none;">${escapeHtml(name)}</a>`;
    const expandButton = (label) => `<button type="button" data-preview-expand title="${expandTitle}"
        style="${BADGE_STYLE}background:#1e3a8a;color:#bfdbfe;border:0;cursor:pointer;">${label}</button>`;
    const logo = wikidataId ? expandButton(`<img src="assets/img/wikidata-logo.png" alt="Wikidata" style="${LOGO_STYLE}">`) : '';
    return `
        <div data-categories style="display:flex;flex-wrap:wrap;gap:4px;margin:0 0 6px;">
            ${logo}${categories.map(badge).join('')}${more ? expandButton(`${more}+`) : ''}
        </div>
    `;
}

async function expandPreview(preview) {
    preview.removeAttribute('data-collapsed');
    preview.querySelectorAll('[data-preview-expand]').forEach((button) => button.remove());
    preview.querySelectorAll('[data-category-extra]').forEach((badge) => { badge.hidden = false; });
    preview.querySelector('[data-categories] a')?.setAttribute('title', preview.querySelector('[data-categories] a').textContent);
    const qid = preview.dataset.wikidataQid;
    const panel = preview.querySelector('[data-wikidata-panel]');
    if (!qid || !panel) return;
    panel.hidden = false;
    panel.textContent = 'Loading Wikidata…';
    panel.innerHTML = await renderWikidataItem(qid);
}

const SITE_NAMES = { wiktionary: 'Wiktionary' };

const linkStyle = 'color:#60a5fa;';
const anchor = (href, label) => `<a href="${escapeHtml(href)}" target="_blank" rel="noopener" style="${linkStyle}">${label}</a>`;

function renderReadMore(pageUrl) {
    return anchor(pageUrl, `Continue reading on Wikipedia <img src="assets/img/wikipedia-globe.png" alt="" style="${LOGO_STYLE}">`);
}

const WIKIDATA_API = 'https://www.wikidata.org/w/api.php';
const WIKIDATA_PROPERTIES = [
    ['P31', 'instance of', '?item wdt:P31 wd:%s.', 'background:#374151;color:#e5e7eb;'],
    ['P131', 'located in', '?item wdt:P131+ wd:%s.', 'background:#134e4a;color:#ccfbf1;']
];

const wikidataUrl = (id) => `https://www.wikidata.org/wiki/${id}`;
const wikidataQuery = (params) => fetchJson(`${WIKIDATA_API}?${new URLSearchParams({ ...params, format: 'json', origin: '*' })}`);

const SPARQL_ENDPOINT = 'https://query-next.wikidata.org/';

function sparqlUrl(pattern, countries) {
    const countryFilter = countries.length
        ? `\n  VALUES ?country { ${countries.map((id) => `wd:${id}`).join(' ')} }\n  ?item wdt:P17 ?country.`
        : '';
    const query = [
        'SELECT ?item ?itemLabel ?itemDescription',
        '  (GROUP_CONCAT(DISTINCT ?instanceOfLabel; separator=", ") AS ?instanceOf)',
        '  (GROUP_CONCAT(DISTINCT ?locatedInLabel; separator=", ") AS ?locatedIn)',
        'WHERE {',
        `  ${pattern}${countryFilter}`,
        '  OPTIONAL { ?item wdt:P31 ?instanceOfItem. }',
        '  OPTIONAL { ?item wdt:P131 ?locatedInItem. }',
        '  SERVICE wikibase:label {',
        '    bd:serviceParam wikibase:language "en".',
        '    ?item rdfs:label ?itemLabel; schema:description ?itemDescription.',
        '    ?instanceOfItem rdfs:label ?instanceOfLabel.',
        '    ?locatedInItem rdfs:label ?locatedInLabel.',
        '  }',
        '}',
        'GROUP BY ?item ?itemLabel ?itemDescription'
    ].join('\n');
    return `${SPARQL_ENDPOINT}#${encodeURIComponent(query)}`;
}

function renderStatementPills(statements, countries, labels) {
    const countryName = countries.map((id) => labels[id] || id).join(' or ');
    const pills = statements.flatMap(([, name, pattern, style, ids]) => ids.map((id) => {
        const label = labels[id] || id;
        const title = `Query all items ${name} ${label}${countries.length ? ` in ${countryName}` : ''}`;
        return `<a href="${escapeHtml(sparqlUrl(pattern.replace('%s', id), countries))}" target="_blank" rel="noopener" title="${escapeHtml(title)}"
            style="${BADGE_STYLE}${style}text-decoration:none;">${escapeHtml(label)}</a>`;
    }));
    return pills.length ? `<div style="display:flex;flex-wrap:wrap;gap:4px;margin:0 0 4px;">${pills.join('')}</div>` : '';
}

function claimValues(data, property) {
    const claims = (data?.claims?.[property] || []).filter((claim) => claim.rank !== 'deprecated');
    const preferred = claims.filter((claim) => claim.rank === 'preferred');
    return (preferred.length ? preferred : claims)
        .map((claim) => claim.mainsnak?.datavalue?.value?.id)
        .filter((id) => /^Q\d+$/.test(id || ''));
}

async function fetchLabels(ids) {
    if (!ids.length) return {};
    const data = await wikidataQuery({ action: 'wbgetentities', ids: ids.slice(0, 50).join('|'), props: 'labels', languages: 'en' });
    return Object.fromEntries(Object.entries(data?.entities || {}).map(([id, entity]) => [id, entity.labels?.en?.value]));
}

export async function renderWikidataItem(qid) {
    if (!/^Q\d+$/.test(qid || '')) return '';
    const [entityData, countryData, ...claimData] = await Promise.all([
        wikidataQuery({ action: 'wbgetentities', ids: qid, props: 'labels|aliases|descriptions|sitelinks/urls', languages: 'en' }),
        wikidataQuery({ action: 'wbgetclaims', entity: qid, property: 'P17' }),
        ...WIKIDATA_PROPERTIES.map(([property]) => wikidataQuery({ action: 'wbgetclaims', entity: qid, property }))
    ]);
    const entity = entityData?.entities?.[qid];
    const label = entity?.labels?.en?.value;
    const itemLink = anchor(wikidataUrl(qid), `<img src="assets/img/wikidata-logo.png" alt="Wikidata" style="${LOGO_STYLE}"> ${escapeHtml(label || qid)}`);
    if (!entity || entity.missing !== undefined) return `<div>${itemLink}</div>`;

    const countries = claimValues(countryData, 'P17').filter((id) => id !== qid);
    const statements = WIKIDATA_PROPERTIES.map(([property, ...rest], index) => [property, ...rest, claimValues(claimData[index], property)]);
    const labels = await fetchLabels([...new Set([...statements.flatMap((statement) => statement.at(-1)), ...countries])]);

    const description = entity.descriptions?.en?.value;
    const aliases = (entity.aliases?.en || []).map((alias) => alias.value);
    const sitelinks = Object.entries(entity.sitelinks || {})
        .filter(([site, link]) => site !== 'enwiki' && /^en[a-z]+$/.test(site) && /^https:\/\/en\.[a-z]+\.org\//.test(link.url || ''))
        .map(([site, link]) => {
            const project = site.slice(2);
            return anchor(link.url, SITE_NAMES[project] || project.charAt(0).toUpperCase() + project.slice(1));
        });

    return `
        <div style="font-size:0.9em;border:1px solid #374151;border-radius:4px;padding:6px;">
            <div style="margin-bottom:4px;font-weight:600;">${itemLink}</div>
            ${renderStatementPills(statements, countries, labels)}
            ${description ? `<div style="color:#d1d5db;">${escapeHtml(description)}</div>` : ''}
            ${aliases.length ? `<div style="color:#9ca3af;">Also known as: ${aliases.map(escapeHtml).join(', ')}</div>` : ''}
            ${sitelinks.length ? `<div style="margin-top:4px;">${sitelinks.join(' <span style="color:#9ca3af;">|</span> ')}</div>` : ''}
        </div>
    `;
}

if (typeof document !== 'undefined' && !globalThis.__amcheWikipediaPreviewClick) {
    globalThis.__amcheWikipediaPreviewClick = true;
    document.addEventListener('click', (event) => {
        const preview = event.target.closest?.('[data-wikipedia-preview][data-collapsed]');
        if (!preview || !event.target.closest('[data-categories]')) return;
        event.preventDefault();
        event.stopPropagation();
        expandPreview(preview);
    }, true);
}
