import { describe, it, expect, vi, afterEach } from 'vitest';
import { dataFunctions, handlers, renderWikidataItem } from '../../config/world.js';

const URL_BASE = 'https://en.wikipedia.org/w/api.php';

describe('world wikipedia dataFunction', () => {
    afterEach(() => vi.unstubAllGlobals());

    const searchResponse = (pages = {}) => ({ ok: true, json: async () => ({ query: { pages } }) });

    const config = {
        search: [
            { minzoom: 0, grid: 2, limit: 125, templates: ['Infobox country', 'Infobox settlement'] },
            { minzoom: 5, grid: 2, limit: 250, templates: ['Infobox settlement', 'Infobox mountain'] },
            { minzoom: 8, grid: 2, limit: 350 },
            { minzoom: 11, grid: 1, limit: 500 }
        ]
    };

    it.each([[2, 4, 125], [6, 4, 250], [9, 4, 350], [11, 1, 500], [15, 1, 500]])(
        'uses the search band for zoom %s with a bounded number of requests',
        async (zoom, requests, limit) => {
            const fetchMock = vi.fn(async () => searchResponse());
            vi.stubGlobal('fetch', fetchMock);
            const result = await dataFunctions.wikipedia({ url: URL_BASE, bbox: [-180, -85, 180, 85], zoom, config });
            expect(fetchMock).toHaveBeenCalledTimes(requests);
            for (const [url] of fetchMock.mock.calls) {
                const params = new URL(url).searchParams;
                expect(params.get('generator')).toBe('search');
                expect(params.get('gsrlimit')).toBe(String(limit));
                expect(params.get('gsrsearch')).toMatch(/^nearcoord:\d+km,/);
                expect(params.get('coprimary')).toBe('primary');
                expect(params.get('colimit')).toBe('max');
            }
            expect(result.features).toEqual([]);
        }
    );

    it('filters each band by its infobox templates', async () => {
        const searches = [];
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            searches.push(new URL(url).searchParams.get('gsrsearch'));
            return searchResponse();
        }));
        await dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 75, 16], zoom: 6, config });
        await dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 74, 15], zoom: 12, config });
        expect(searches.slice(0, 4).every(q => q.endsWith(' hastemplate:"Infobox settlement|Infobox mountain"'))).toBe(true);
        expect(searches[4]).not.toContain('hastemplate');
    });

    it('caps the result limit at the API maximum', async () => {
        const fetchMock = vi.fn(async () => searchResponse());
        vi.stubGlobal('fetch', fetchMock);
        await dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 74, 15], zoom: 9, config: { search: [{ limit: 5000 }] } });
        expect(fetchMock).toHaveBeenCalledTimes(1);
        const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
        expect(params.get('gsrlimit')).toBe('500');
        expect(params.get('gsrsearch')).not.toContain('hastemplate');
    });

    it('uses its own search bands when the layer sets none', async () => {
        const fetchMock = vi.fn(async () => searchResponse());
        vi.stubGlobal('fetch', fetchMock);
        await dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 74, 15], zoom: 9 });
        expect(fetchMock).toHaveBeenCalledTimes(4);
        const params = new URL(fetchMock.mock.calls[0][0]).searchParams;
        expect(params.get('gsrlimit')).toBe('350');
        expect(params.get('gsrsearch')).toContain('hastemplate:"Infobox settlement|');
    });

    it('gives the viewport loader one cache per search band', () => {
        expect(dataFunctions.wikipedia.viewport.viewportZoomLevels).toEqual([0, 5, 8, 11, 13, 15]);
    });

    it('rejects the whole view on a rate limit so the area is not cached as loaded', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })));
        await expect(dataFunctions.wikipedia({ url: URL_BASE, bbox: [73.7, 15.4, 73.8, 15.5], zoom: 12 }))
            .rejects.toMatchObject({ isRateLimit: true, retryAfterMs: 10000 });
    });

    it('keeps overview dots at real article coordinates inside their sampled cell', async () => {
        let pageid = 0;
        const controller = new AbortController();
        vi.stubGlobal('fetch', vi.fn(async (url, { signal }) => {
            expect(signal).toBe(controller.signal);
            const query = new URL(url).searchParams.get('gsrsearch');
            const [, lat, lon] = query.split(',').map(parseFloat);
            const id = ++pageid;
            return {
                ok: true,
                json: async () => ({ query: { pages: {
                    [id]: { pageid: id, title: `Article ${id}`, coordinates: [{ lat, lon }] },
                    100: { pageid: 100, title: 'Outside', coordinates: [{ lat: -60, lon: -60 }] },
                    101: { pageid: 101, title: 'Missing coordinate' }
                } } })
            };
        }));
        const result = await dataFunctions.wikipedia({
            url: URL_BASE, bbox: [73, 14, 75, 16], zoom: 6, signal: controller.signal, config
        });
        expect(result.features).toHaveLength(4);
        expect(result.features.every(f => f.geometry.coordinates[0] >= 73
            && f.geometry.coordinates[0] <= 75 && f.properties.title !== 'Outside')).toBe(true);
    });

    it('does not cache failed overview queries as empty successful views', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429 })));
        await expect(dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 75, 16], zoom: 6 }))
            .rejects.toMatchObject({ isRateLimit: true, retryAfterMs: 10000 });
    });

    it('rejects ignored geographic search filters instead of showing unrelated search results', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({
            ok: true,
            json: async () => ({ warnings: { search: { '*': 'The geo distance could not be parsed.' } } })
        })));
        await expect(dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 75, 16], zoom: 6 }))
            .rejects.toThrow('geo distance could not be parsed');
    });
});

describe('world wikipediaSummary handler', () => {
    afterEach(() => vi.unstubAllGlobals());

    const stubWikipedia = (categories, entities = {}) => vi.stubGlobal('fetch', vi.fn(async (url) => ({
        ok: true,
        json: async () => url.includes('rest_v1')
            ? { extract: 'A fort <b>in</b> Goa.', thumbnail: { source: 'https://upload.wikimedia.org/x.jpg' } }
            : url.includes('wikidata.org') ? { entities } : { parse: { categories } }
    })));

    it('shows the first visible category as a subtitle with the rest behind an ellipsis', async () => {
        stubWikipedia([
            { category: 'Coordinates_on_Wikidata', hidden: true },
            { category: 'Forts_in_Goa' },
            { category: 'Portuguese_forts_in_India' },
            { category: 'Colonial_Goa' }
        ]);
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Fort Aguada' } } });
        const badges = [...html.matchAll(/<a [^>]*?(data-category-extra hidden)?\s*style="[^"]*">([^<]+)<\/a>/g)]
            .map(([, hidden, name]) => [name, Boolean(hidden)]);
        expect(badges.slice(0, 3)).toEqual([
            ['Forts in Goa', false],
            ['Portuguese forts in India', true],
            ['Colonial Goa', true]
        ]);
        expect(html).toMatch(/<button type="button" data-preview-expand[^>]*>2\+<\/button>/);
        expect(html).not.toContain('<ul');
        expect(html).toContain('Category%3APortuguese_forts_in_India');
        expect(html).toContain('Colonial Goa');
        expect(html).not.toContain('Coordinates on Wikidata');
        expect(html).toContain('A fort &#60;b&#62;in&#60;/b&#62; Goa.');
    });

    it('shows a single category without the ellipsis and still renders when categories fail', async () => {
        stubWikipedia([{ category: 'Forts_in_Goa' }]);
        const single = await handlers.wikipediaSummary({ feature: { properties: { title: 'Fort Aguada' } } });
        expect(single).toContain('Forts in Goa');
        expect(single).not.toContain('data-preview-expand');
        expect(single).not.toContain('data-collapsed');

        vi.stubGlobal('fetch', vi.fn(async (url) => url.includes('rest_v1')
            ? { ok: true, json: async () => ({ extract: 'Summary only' }) }
            : Promise.reject(new Error('network'))));
        const noCategories = await handlers.wikipediaSummary({ feature: { properties: { title: 'Fort Aguada' } } });
        expect(noCategories).toContain('Summary only');
        expect(noCategories).toContain('Continue reading on Wikipedia');
    });

    it('links the thumbnail to the article media viewer and keeps categories in their own row', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url) => ({
            ok: true,
            json: async () => url.includes('rest_v1')
                ? {
                    extract: 'A village.',
                    thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/commons/thumb/1/1a/Maternity_Hospital.jpg/330px-Maternity_Hospital.jpg?utm_source=x' },
                    originalimage: { source: 'https://upload.wikimedia.org/wikipedia/commons/1/1a/Maternity_Hospital.jpg' }
                }
                : { parse: { categories: [{ category: 'Villages_in_North_Goa_district' }] } }
        })));
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Socorro, Goa' } } });
        expect(html).toContain('href="https://en.wikipedia.org/wiki/Socorro%2C_Goa#/media/File:Maternity_Hospital.jpg"');
        expect(html.indexOf('data-categories')).toBeLessThan(html.indexOf('<img'));
        expect(html).toMatch(/<\/div>\s*<div style="overflow:hidden;">\s*<a [^>]*#\/media\/File:/);
    });

    it('derives the media file from a thumbnail URL when there is no original image', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url) => ({
            ok: true,
            json: async () => url.includes('rest_v1')
                ? { extract: 'Logo.', thumbnail: { source: 'https://upload.wikimedia.org/wikipedia/en/thumb/a/ab/Some_logo.svg/120px-Some_logo.svg.png' } }
                : { parse: { categories: [] } }
        })));
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Logo' } } });
        expect(html).toContain('#/media/File:Some_logo.svg"');
    });

    it('puts the Wikidata logo in the more pill without querying Wikidata', async () => {
        const fetchMock = vi.fn(async (url) => ({
            ok: true,
            json: async () => url.includes('rest_v1')
                ? { extract: 'City', wikibase_item: 'Q214681' }
                : { parse: { categories: [{ category: 'Cities_in_Goa' }, { category: 'Capitals' }] } }
        }));
        vi.stubGlobal('fetch', fetchMock);
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Panaji' } } });
        expect(html).toMatch(/<div data-wikipedia-preview data-collapsed data-wikidata-qid="Q214681"/);
        const row = html.slice(html.indexOf('data-categories'));
        const order = ['wikidata-logo.png', '>Cities in Goa<', '>Capitals<', '>1+<'].map((text) => row.indexOf(text));
        expect(order.every((index, i) => index > 0 && (i === 0 || index > order[i - 1]))).toBe(true);
        expect(html.indexOf('data-wikidata-panel')).toBeLessThan(html.indexOf('data-categories'));
        expect(html.indexOf('data-categories')).toBeLessThan(html.indexOf('City</p>'));
        expect(html).toMatch(/Continue reading on Wikipedia <img src="assets\/img\/wikipedia-globe.png"/);
        expect(fetchMock.mock.calls.some(([url]) => url.includes('wikidata.org'))).toBe(false);
    });

    it('shows a logo-only more pill for a single category with a Wikidata item', async () => {
        vi.stubGlobal('fetch', vi.fn(async (url) => ({
            ok: true,
            json: async () => url.includes('rest_v1')
                ? { extract: 'City', wikibase_item: 'Q1' }
                : { parse: { categories: [{ category: 'Cities_in_Goa' }] } }
        })));
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Panaji' } } });
        expect(html).toMatch(/data-preview-expand[^>]*><img src="assets\/img\/wikidata-logo.png"/);
        expect(html).not.toMatch(/>\d+\+</);
    });

    it('omits the Wikidata logo when the article has no item', async () => {
        stubWikipedia([]);
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Nowhere' } } });
        expect(html).toContain('Continue reading on Wikipedia');
        expect(html).not.toContain('data-wikidata-qid');
        expect(html).not.toContain('data-preview-expand');
    });
});

describe('renderWikidataItem', () => {
    afterEach(() => vi.unstubAllGlobals());

    const claim = (id, rank = 'normal') => ({ rank, mainsnak: { datavalue: { value: { id } } } });

    const stubWikidata = ({ entity, claims = {}, labels = {} }) => {
        const fetchMock = vi.fn(async (url) => {
            const params = new URL(url).searchParams;
            const json = params.get('action') === 'wbgetclaims'
                ? { claims: { [params.get('property')]: claims[params.get('property')] || [] } }
                : params.get('props') === 'labels'
                    ? { entities: Object.fromEntries(params.get('ids').split('|').map(id => [id, { labels: { en: { value: labels[id] } } }])) }
                    : { entities: { [entity.id]: entity } };
            return { ok: true, json: async () => json };
        });
        vi.stubGlobal('fetch', fetchMock);
        return fetchMock;
    };

    const sparql = (html, label) => {
        const href = html.match(new RegExp(`<a href="(https://query-next.wikidata.org/#[^"]+)"[^>]*>${label}</a>`))?.[1];
        return href && decodeURIComponent(href.split('#')[1]);
    };

    it('shows the labelled item link, P31/P131 pills linking to country-filtered queries, aliases and sitelinks', async () => {
        const fetchMock = stubWikidata({
            entity: {
                id: 'Q214681',
                labels: { en: { value: 'Panaji' } },
                descriptions: { en: { value: 'capital city of Goa, India' } },
                aliases: { en: [{ value: 'Panjim' }, { value: 'Pangim <b>' }] },
                sitelinks: {
                    enwiki: { url: 'https://en.wikipedia.org/wiki/Panaji' },
                    enwikivoyage: { url: 'https://en.wikivoyage.org/wiki/Panaji' },
                    frwiki: { url: 'https://fr.wikipedia.org/wiki/Panaji' },
                    commonswiki: { url: 'https://commons.wikimedia.org/wiki/Category:Panaji' }
                }
            },
            claims: { P17: [claim('Q668')], P31: [claim('Q515'), claim('Q56061')], P131: [claim('Q108234')] },
            labels: { Q515: 'city', Q56061: 'administrative territorial entity', Q108234: 'North Goa district', Q668: 'India' }
        });
        const html = await renderWikidataItem('Q214681');
        const entityParams = new URL(fetchMock.mock.calls[0][0]).searchParams;
        expect(entityParams.get('ids')).toBe('Q214681');
        expect(entityParams.get('props')).toBe('labels|aliases|descriptions|sitelinks/urls');
        expect(fetchMock.mock.calls.filter(([url]) => url.includes('wbgetclaims')).map(([url]) => new URL(url).searchParams.get('property')))
            .toEqual(['P17', 'P31', 'P131']);
        expect(html).toMatch(/<a href="https:\/\/www.wikidata.org\/wiki\/Q214681"[^>]*><img src="assets\/img\/wikidata-logo.png"[^>]*> Panaji<\/a>/);
        expect(html).not.toContain('> Q214681<');
        const pills = [...html.matchAll(/<a href="https:\/\/query-next.wikidata.org[^>]*>([^<]+)<\/a>/g)].map(([, label]) => label);
        expect(pills).toEqual(['city', 'administrative territorial entity', 'North Goa district']);
        expect(sparql(html, 'city')).toContain('?item wdt:P31 wd:Q515.');
        expect(sparql(html, 'city')).toContain('VALUES ?country { wd:Q668 }');
        expect(sparql(html, 'North Goa district')).toContain('?item wdt:P131+ wd:Q108234.');
        expect(sparql(html, 'North Goa district')).toMatch(/^SELECT \?item \?itemLabel \?itemDescription[\s\S]*AS \?instanceOf\)[\s\S]*AS \?locatedIn\)/);
        expect(sparql(html, 'North Goa district')).toContain('OPTIONAL { ?item wdt:P131 ?locatedInItem. }');
        expect(html).toContain('title="Query all items located in North Goa district in India"');
        expect(html).toContain('capital city of Goa, India');
        expect(html).toContain('Also known as: Panjim, Pangim &#60;b&#62;');
        expect(html).toContain('href="https://en.wikivoyage.org/wiki/Panaji"');
        expect(html).not.toContain('en.wikipedia.org');
    });

    it('skips the country filter when the item has no country or is the country itself', async () => {
        stubWikidata({
            entity: { id: 'Q668', labels: { en: { value: 'India' } } },
            claims: { P17: [claim('Q668')], P31: [claim('Q6256')] },
            labels: { Q6256: 'country' }
        });
        const html = await renderWikidataItem('Q668');
        expect(sparql(html, 'country')).toContain('?item wdt:P31 wd:Q6256.');
        expect(sparql(html, 'country')).not.toContain('P17');
    });

    it('prefers preferred-rank values, skips deprecated ones and omits empty properties', async () => {
        const fetchMock = stubWikidata({
            entity: { id: 'Q1', labels: { en: { value: 'Somewhere' } } },
            claims: { P31: [claim('Q2'), claim('Q3', 'preferred'), claim('Q4', 'deprecated')] },
            labels: { Q3: 'town' }
        });
        const html = await renderWikidataItem('Q1');
        expect(html).toContain('>town</a>');
        expect(html).not.toContain('Q2');
        expect(html).not.toContain('Q4');
        expect(html.match(/query-next\.wikidata\.org/g)).toHaveLength(1);
        expect(new URL(fetchMock.mock.calls.at(-1)[0]).searchParams.get('ids')).toBe('Q3');
    });

    it('falls back to the item link when the lookup fails and ignores invalid ids', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })));
        expect(await renderWikidataItem('Q1')).toContain('https://www.wikidata.org/wiki/Q1');
        expect(await renderWikidataItem('not-a-qid')).toBe('');
    });
});
