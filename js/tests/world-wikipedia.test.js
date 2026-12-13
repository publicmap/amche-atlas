import { describe, it, expect, vi, afterEach } from 'vitest';
import { dataFunctions, handlers } from '../../config/world.js';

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

    it('caps the result limit at the API maximum and defaults to one unfiltered search', async () => {
        const fetchMock = vi.fn(async () => searchResponse());
        vi.stubGlobal('fetch', fetchMock);
        await dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 74, 15], zoom: 9, config: { search: [{ limit: 5000 }] } });
        await dataFunctions.wikipedia({ url: URL_BASE, bbox: [73, 14, 74, 15], zoom: 9 });
        expect(fetchMock).toHaveBeenCalledTimes(2);
        for (const [url] of fetchMock.mock.calls) {
            const params = new URL(url).searchParams;
            expect(params.get('gsrlimit')).toBe('500');
            expect(params.get('gsrsearch')).not.toContain('hastemplate');
        }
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

    const stubWikipedia = (categories) => vi.stubGlobal('fetch', vi.fn(async (url) => ({
        ok: true,
        json: async () => url.includes('rest_v1')
            ? { extract: 'A fort <b>in</b> Goa.', thumbnail: { source: 'https://upload.wikimedia.org/x.jpg' } }
            : { parse: { categories } }
    })));

    it('shows the first visible category as a subtitle with the rest behind an ellipsis', async () => {
        stubWikipedia([
            { category: 'Coordinates_on_Wikidata', hidden: true },
            { category: 'Forts_in_Goa' },
            { category: 'Portuguese_forts_in_India' },
            { category: 'Colonial_Goa' }
        ]);
        const html = await handlers.wikipediaSummary({ feature: { properties: { title: 'Fort Aguada' } } });
        const summary = html.match(/<summary[^>]*>([\s\S]*?)<\/summary>/)[1];
        expect(summary).toContain('Forts in Goa');
        expect(summary).toContain('…');
        expect(summary).not.toContain('Portuguese forts');
        expect(html).toContain('Category%3APortuguese_forts_in_India');
        expect(html).toContain('Colonial Goa');
        expect(html).not.toContain('Coordinates on Wikidata');
        expect(html).toContain('A fort &#60;b&#62;in&#60;/b&#62; Goa.');
    });

    it('shows a single category without the ellipsis and still renders when categories fail', async () => {
        stubWikipedia([{ category: 'Forts_in_Goa' }]);
        const single = await handlers.wikipediaSummary({ feature: { properties: { title: 'Fort Aguada' } } });
        expect(single).toContain('Forts in Goa');
        expect(single).not.toContain('<details');

        vi.stubGlobal('fetch', vi.fn(async (url) => url.includes('rest_v1')
            ? { ok: true, json: async () => ({ extract: 'Summary only' }) }
            : Promise.reject(new Error('network'))));
        const noCategories = await handlers.wikipediaSummary({ feature: { properties: { title: 'Fort Aguada' } } });
        expect(noCategories).toContain('Summary only');
        expect(noCategories).toContain('Read on Wikipedia');
    });
});
