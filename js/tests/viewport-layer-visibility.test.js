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
        expect(api._map.addSource).toHaveBeenCalledWith('geojson-world-wikipedia', expect.objectContaining({ type: 'geojson' }));
        expect(api._addGeoJSONLayers).toHaveBeenCalledWith(config.id, config, 'geojson-world-wikipedia', true);
        expect(api._startOverpassLoader).toHaveBeenCalledWith(config.id, config, true);
    });
});
