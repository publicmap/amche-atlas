/**
 * Wikipedia article preview for the World atlas "wikipedia" layer: summary,
 * categories and an on-demand Wikidata panel.
 */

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
