import { describe, it, expect, vi, afterEach } from 'vitest';
import { dataFunctions } from '../../config/world.js';

const URL_BASE = 'https://en.wikipedia.org/w/api.php';

const geosearchResponse = (articles) => ({
    ok: true,
    status: 200,
    json: async () => ({ query: { geosearch: articles } })
});

describe('world wikipedia dataFunction', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('splits the viewport into tiles the geosearch API accepts and dedupes articles', async () => {
        const requested = [];
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            requested.push(new URL(url).searchParams.get('gsbbox'));
            return geosearchResponse([
                { pageid: 1, title: 'Panaji', lat: 15.49, lon: 73.82 },
                { pageid: 2, title: 'Old Goa', lat: 15.50, lon: 73.91 }
            ]);
        }));

        const bbox = [73.7, 15.4, 74.0, 15.6];
        const result = await dataFunctions.wikipedia({ url: URL_BASE, bbox });

        expect(requested).toHaveLength(4);
        for (const tile of requested) {
            const [north, west, south, east] = tile.split('|').map(Number);
            expect(north - south).toBeLessThanOrEqual(0.15 + 1e-9);
            expect(east - west).toBeLessThanOrEqual(0.15 + 1e-9);
            expect(west).toBeGreaterThanOrEqual(bbox[0]);
            expect(east).toBeLessThanOrEqual(bbox[2]);
        }

        expect(result.features.map((f) => f.id)).toEqual([1, 2]);
        expect(result.features[0]).toMatchObject({
            geometry: { type: 'Point', coordinates: [73.82, 15.49] },
            properties: { title: 'Panaji' }
        });
    });

    it('splits a tile that hits the 500 result cap into quarters', async () => {
        const requested = [];
        vi.stubGlobal('fetch', vi.fn(async (url) => {
            const gsbbox = new URL(url).searchParams.get('gsbbox');
            requested.push(gsbbox);
            const full = Array.from({ length: 500 }, (_, i) => ({ pageid: i, title: `A${i}`, lat: 48.85, lon: 2.35 }));
            const quarter = [{ pageid: 1000 + requested.length, title: gsbbox, lat: 48.85, lon: 2.35 }];
            return geosearchResponse(requested.length === 1 ? full : quarter);
        }));

        const result = await dataFunctions.wikipedia({ url: URL_BASE, bbox: [2.3, 48.8, 2.4, 48.9] });

        expect(requested).toHaveLength(5);
        // The quarters replace the capped parent result rather than adding to it.
        expect(result.features).toHaveLength(4);
    });

    it('rejects the whole view on a rate limit so the area is not cached as loaded', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 429, json: async () => ({}) })));

        await expect(dataFunctions.wikipedia({ url: URL_BASE, bbox: [73.7, 15.4, 73.8, 15.5] }))
            .rejects.toMatchObject({ isRateLimit: true, retryAfterMs: 10000 });
    });

    it.each([[2, 4, 125], [6, 4, 250], [9, 4, 350]])(
        'uses a bounded overview at zoom %s',
        async (zoom, requests, limit) => {
            const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({}) }));
            vi.stubGlobal('fetch', fetchMock);
            const result = await dataFunctions.wikipedia({ url: URL_BASE, bbox: [-180, -85, 180, 85], zoom });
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

    it('keeps overview dots at real article coordinates inside their sampled cell', async () => {
        let pageid = 0;
        const controller = new AbortController();
        vi.stubGlobal('fetch', vi.fn(async (url, { signal }) => {
            expect(signal).toBe(controller.signal);
            const query = new URL(url).searchParams.get('gsrsearch');
            const [, lat, lon] = query.split(',').map(Number);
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
            url: URL_BASE, bbox: [73, 14, 75, 16], zoom: 6, signal: controller.signal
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
