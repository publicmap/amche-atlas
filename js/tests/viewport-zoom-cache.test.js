import { describe, it, expect, vi, afterEach } from 'vitest';
import { OverpassLoader } from '../overpass-loader.js';

const feature = (id) => ({
    type: 'Feature', id, properties: { title: id },
    geometry: { type: 'Point', coordinates: [73.8, 15.5] }
});

function createLoader(config = {}) {
    let zoom = 6;
    let bbox = [73, 14, 75, 16];
    const map = {
        getZoom: () => zoom,
        getCanvas: () => ({ clientWidth: 1200, clientHeight: 900 }),
        project: ([lng, lat]) => ({
            x: (lng - 73) * 60 * 2 ** (zoom - 6),
            y: (lat - 14) * 60 * 2 ** (zoom - 6)
        }),
        getBounds: () => ({
            getWest: () => bbox[0], getSouth: () => bbox[1],
            getEast: () => bbox[2], getNorth: () => bbox[3]
        }),
        on: vi.fn(), off: vi.fn()
    };
    const onData = vi.fn();
    const fetchFeatures = vi.fn(async (_bbox, _signal, currentZoom) => [feature(`zoom-${currentZoom}`)]);
    const loader = new OverpassLoader({
        map, groupId: 'wikipedia', config: { bboxBuffer: 1, ...config }, onData, fetchFeatures
    });
    loader._enabled = true;
    return { loader, onData, fetchFeatures, setZoom: value => { zoom = value; }, setBbox: value => { bbox = value; } };
}

describe('viewport zoom-band caching', () => {
    afterEach(() => vi.restoreAllMocks());

    it('fetches detail inside an already sampled overview and restores each band independently', async () => {
        const { loader, onData, fetchFeatures, setZoom } = createLoader({ viewportZoomLevels: [0, 5, 8, 11] });
        await loader._maybeFetch();
        setZoom(12);
        await loader._maybeFetch();
        expect(fetchFeatures).toHaveBeenCalledTimes(2);
        expect(onData.mock.lastCall[0].features.map(f => f.id)).toEqual(['zoom-12']);
        setZoom(6);
        await loader._maybeFetch();
        expect(fetchFeatures).toHaveBeenCalledTimes(2);
        expect(onData.mock.lastCall[0].features.map(f => f.id)).toEqual(['zoom-6']);
        loader.destroy();
    });

    it('fetches newly visited areas at low zoom without refetching within a cached band', async () => {
        const { loader, fetchFeatures, setZoom, setBbox } = createLoader({ viewportZoomLevels: [0, 5, 8, 11] });
        await loader._maybeFetch();
        setZoom(7);
        await loader._maybeFetch();
        expect(fetchFeatures).toHaveBeenCalledTimes(1);
        setBbox([1, 48, 3, 50]);
        await loader._maybeFetch();
        expect(fetchFeatures).toHaveBeenCalledTimes(2);
        loader.destroy();
    });

    it('keeps the original bbox-only cache behavior for layers without zoom bands', async () => {
        const { loader, fetchFeatures, setZoom } = createLoader();
        await loader._maybeFetch();
        setZoom(12);
        await loader._maybeFetch();
        expect(fetchFeatures).toHaveBeenCalledTimes(1);
        loader.destroy();
    });

    it('re-samples cached overview points on zoom without making more requests', async () => {
        const { loader, onData, fetchFeatures, setZoom } = createLoader({
            viewportZoomLevels: [0, 11],
            viewportSampling: { spacing: 60, maxFeatures: 500, maxzoom: 11 }
        });
        const nearby = feature('nearby');
        nearby.geometry.coordinates = [73.1, 15.1];
        fetchFeatures.mockResolvedValue([feature('first'), nearby]);
        await loader._maybeFetch();
        expect(onData.mock.lastCall[0].features).toHaveLength(1);
        setZoom(7);
        await loader._maybeFetch();
        expect(onData.mock.lastCall[0].features).toHaveLength(2);
        expect(fetchFeatures).toHaveBeenCalledTimes(1);
        loader.destroy();
    });

    it('ignores stale responses and keeps the newer request abortable', async () => {
        const { loader, onData, fetchFeatures, setZoom } = createLoader({ viewportZoomLevels: [0, 11] });
        let resolveOld, resolveNew;
        fetchFeatures.mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
            .mockImplementationOnce(() => new Promise(resolve => { resolveNew = resolve; }));
        const oldRequest = loader._maybeFetch();
        const oldSignal = fetchFeatures.mock.calls[0][1];
        setZoom(12);
        const newRequest = loader._maybeFetch();
        const newController = loader._abortController;
        expect(oldSignal.aborted).toBe(true);
        resolveOld([feature('stale')]);
        await oldRequest;
        expect(loader._abortController).toBe(newController);
        resolveNew([feature('detail')]);
        await newRequest;
        expect(onData.mock.lastCall[0].features.map(f => f.id)).toEqual(['detail']);
        loader.destroy();
    });

    it('retains visible overview dots while a higher band loads and adds new dots around them', async () => {
        const { loader, onData, fetchFeatures, setZoom } = createLoader({
            viewportZoomLevels: [0, 5, 8, 11],
            viewportSampling: { spacing: 60, maxFeatures: 500, maxzoom: 11 }
        });
        fetchFeatures.mockResolvedValueOnce([feature('existing')]);
        await loader._maybeFetch();
        onData.mockClear();
        let resolveDetail;
        fetchFeatures.mockImplementationOnce(() => new Promise(resolve => { resolveDetail = resolve; }));
        setZoom(9);
        const request = loader._maybeFetch();
        expect(onData.mock.lastCall[0].features.map(f => f.id)).toEqual(['existing']);
        const addition = feature('addition');
        addition.geometry.coordinates = [74.9, 15.5];
        resolveDetail([addition]);
        await request;
        expect(onData.mock.lastCall[0].features.map(f => f.id)).toEqual(['existing', 'addition']);
        expect(onData.mock.calls.every(([data]) => data.features.length > 0)).toBe(true);
        expect(fetchFeatures).toHaveBeenCalledTimes(2);
        loader.destroy();
    });

    it('keeps the previous display if a new zoom-band request fails', async () => {
        const { loader, onData, fetchFeatures, setZoom } = createLoader({
            viewportZoomLevels: [0, 5, 8, 11],
            viewportSampling: { spacing: 60, maxFeatures: 500, maxzoom: 11 }
        });
        fetchFeatures.mockResolvedValueOnce([feature('existing')]);
        await loader._maybeFetch();
        onData.mockClear();
        loader._onError = vi.fn();
        fetchFeatures.mockRejectedValueOnce(new Error('Network failure'));
        setZoom(9);
        await loader._maybeFetch();
        expect(onData.mock.calls.every(([data]) => data.features.some(f => f.id === 'existing'))).toBe(true);
        expect(loader._onError).toHaveBeenCalledOnce();
        loader.destroy();
    });

    it('carries existing dots into full detail without treating inherited points as fetched coverage', async () => {
        const { loader, onData, fetchFeatures, setZoom } = createLoader({
            viewportZoomLevels: [0, 11],
            viewportSampling: { spacing: 60, maxFeatures: 500, maxzoom: 11 }
        });
        const existing = feature('existing');
        existing.geometry.coordinates = [73.01, 14.01];
        fetchFeatures.mockResolvedValueOnce([existing]).mockResolvedValueOnce([feature('detail')]);
        await loader._maybeFetch();
        onData.mockClear();
        setZoom(12);
        await loader._maybeFetch();
        expect(onData.mock.calls.every(([data]) => data.features.some(f => f.id === 'existing'))).toBe(true);
        expect(onData.mock.lastCall[0].features.map(f => f.id)).toEqual(['existing', 'detail']);
        expect(fetchFeatures).toHaveBeenCalledTimes(2);
        loader.destroy();
    });

    it('refetches on idle when the view settles outside the fetched area without a moveend', async () => {
        const { loader, setBbox } = createLoader({ viewportZoomLevels: [0, 11] });
        await loader._maybeFetch();
        loader._scheduleFetch = vi.fn();

        loader._handleIdle();
        expect(loader._scheduleFetch).not.toHaveBeenCalled();

        setBbox([73.5, 14, 75.5, 16]);
        loader._handleIdle();
        expect(loader._scheduleFetch).toHaveBeenCalledTimes(1);
    });

    it('does not schedule idle refetches while a fetch is pending', () => {
        const { loader, setBbox } = createLoader({ viewportZoomLevels: [0, 11] });
        loader._scheduleFetch = vi.fn();
        setBbox([80, 14, 82, 16]);
        loader._inflight = true;
        loader._handleIdle();
        expect(loader._scheduleFetch).not.toHaveBeenCalled();
    });

    it('clamps views that cross the antimeridian so the cache can contain them', async () => {
        const { loader, fetchFeatures, setBbox } = createLoader({ viewportZoomLevels: [0, 11] });
        loader._scheduleFetch = vi.fn();
        setBbox([170, -20, 200, -10]);
        await loader._maybeFetch();
        await loader._maybeFetch();
        expect(fetchFeatures).toHaveBeenCalledTimes(1);
        expect(fetchFeatures.mock.calls[0][0]).toEqual([170, -20, 180, -10]);
        expect(loader._scheduleFetch).not.toHaveBeenCalled();
    });
});
