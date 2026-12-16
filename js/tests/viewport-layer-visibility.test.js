import { describe, it, expect, vi } from 'vitest';
import { MapboxAPI } from '../mapbox-api.js';

describe('viewport layer activation', () => {
    it.each(['js', 'overpass'])('restores existing %s layer visibility when enabled again', async (type) => {
        const source = {};
        const api = {
            _map: { getSource: vi.fn(() => source) },
            _addGeoJSONLayers: vi.fn(),
            _updateGeoJSONLayerVisibility: vi.fn(),
            _startOverpassLoader: vi.fn()
        };
        const config = { id: 'world-wikipedia', type, viewport: true };
        await MapboxAPI.prototype._createOverpassLayer.call(api, config.id, config, true);
        expect(api._updateGeoJSONLayerVisibility).toHaveBeenCalledWith(config.id, config, true);
        expect(api._startOverpassLoader).toHaveBeenCalledWith(config.id, config, true);
        expect(api._addGeoJSONLayers).not.toHaveBeenCalled();
    });

    it('creates a new viewport source before starting the loader', async () => {
        const api = {
            _map: { getSource: vi.fn(() => undefined), addSource: vi.fn() },
            _addGeoJSONLayers: vi.fn(),
            _updateGeoJSONLayerVisibility: vi.fn(),
            _startOverpassLoader: vi.fn()
        };
        const config = { id: 'world-wikipedia', type: 'js', viewport: true };
        await MapboxAPI.prototype._createOverpassLayer.call(api, config.id, config, true);
        expect(api._map.addSource).toHaveBeenCalledWith('geojson-world-wikipedia', expect.not.objectContaining({ promoteId: expect.anything() }));
        expect(api._addGeoJSONLayers).not.toHaveBeenCalled();
        expect(api._startOverpassLoader).toHaveBeenCalledWith(config.id, config, true);
    });

    it('makes a js layer a viewport layer when its data function declares it', async () => {
        const fn = Object.assign(vi.fn(), { viewport: { bboxBuffer: 1.2, viewportZoomLevels: [0, 11] } });
        const api = {
            _resolveJsDataFunction: vi.fn(async () => fn),
            _createOverpassLayer: vi.fn(async () => true),
            _fetchJsLayerData: vi.fn()
        };
        const config = { id: 'wikipedia', type: 'js', url: 'https://example.org', bboxBuffer: 2 };
        await MapboxAPI.prototype._createJsLayer.call(api, config.id, config, true);
        expect(api._createOverpassLayer).toHaveBeenCalledWith(config.id,
            { ...config, viewportZoomLevels: [0, 11] }, true);
        expect(api._fetchJsLayerData).not.toHaveBeenCalled();
    });
});
