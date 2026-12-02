import { describe, it, expect, vi, afterEach } from 'vitest';
import { OSMApi } from '../osm-url-api.js';
import { parseDynamicLayerShorthandString } from '../dynamic-layer-shorthand.js';
import { createConfigsForGroups } from '../osm-element-groups.js';

afterEach(() => vi.restoreAllMocks());

describe('osm() shorthand', () => {
    it('parses compact, long and mixed element lists', () => {
        expect(OSMApi.parseShorthand('osm(w1362344417)')).toEqual([{ type: 'way', id: '1362344417' }]);
        expect(OSMApi.parseShorthand('osm(way/1, R2 ,n3,w1)')).toEqual([
            { type: 'way', id: '1' }, { type: 'relation', id: '2' }, { type: 'node', id: '3' }
        ]);
        expect(OSMApi.parseShorthand('osm(w1,bogus)')).toBeNull();
        expect(OSMApi.parseShorthand('osm()')).toBeNull();
    });

    it('turns a ?layers= entry into a compact id', () => {
        expect(parseDynamicLayerShorthandString('osm(way/1362344417)')).toEqual({ type: 'osm', rid: null, id: 'w1362344417' });
        expect(parseDynamicLayerShorthandString('osm(w1,relation/2)')).toEqual({ type: 'osm', rid: null, id: 'w1,r2' });
        expect(parseDynamicLayerShorthandString('osm:relation/1')).toBeNull();
    });

    it('round-trips layer ids', () => {
        const one = [{ type: 'way', id: '1' }];
        const many = [{ type: 'way', id: '1' }, { type: 'relation', id: '2' }];
        expect(OSMApi.layerIdFor(one)).toBe('osm-way-1');
        expect(OSMApi.layerIdFor(many)).toBe('osm-w1-r2');
        expect(OSMApi.refsFromLayerId('osm-way-1')).toEqual(one);
        expect(OSMApi.refsFromLayerId('osm-w1-r2')).toEqual(many);
        expect(OSMApi.refsFromLayerId('osm-landuse')).toBeNull();
        expect(OSMApi.toShorthand(many)).toBe('osm(w1,r2)');
    });

    it('builds one layer per entry from a single combined fetch', async () => {
        const feature = (ref, name, coords) => ({
            type: 'Feature', id: ref, properties: { name }, geometry: { type: 'Point', coordinates: coords }
        });
        const fetchSpy = vi.spyOn(OSMApi, 'fetchElementsGeoJSON').mockResolvedValue(new Map([
            ['way/1', [feature('way/1', 'A', [73.8, 15.4])]],
            ['relation/2', [feature('relation/2', 'B', [73.9, 15.5])]],
            ['node/3', [feature('node/3', 'C', [74, 15.6])]]
        ]));
        vi.spyOn(OSMApi, 'createConfig').mockImplementation(async (type, id) => ({ id: `osm-${type}-${id}` }));

        const [group, single, missing] = await createConfigsForGroups([
            [{ type: 'way', id: '1' }, { type: 'relation', id: '2' }],
            [{ type: 'node', id: '3' }],
            [{ type: 'way', id: '9' }]
        ]);

        expect(fetchSpy).toHaveBeenCalledTimes(1);
        expect(group.id).toBe('osm-w1-r2');
        expect(group.title).toBe('A, B');
        expect(group.geojson.features).toHaveLength(2);
        expect(group.bbox).toBe('73.8,15.4,73.9,15.5');
        expect(single.id).toBe('osm-node-3');
        expect(missing).toBeInstanceOf(Error);
    });

    it('falls back to the OSM API per element when Overpass fails', async () => {
        vi.spyOn(console, 'warn').mockImplementation(() => {});
        vi.spyOn(OSMApi, 'fetchElementsGeoJSON').mockRejectedValue(new Error('Overpass HTTP 502'));
        const perElement = vi.spyOn(OSMApi, 'fetchElementGeoJSON').mockImplementation(async (type, id) => ({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', id: `${type}/${id}`, properties: {}, geometry: { type: 'Point', coordinates: [73.8, 15.4] } }]
        }));

        const [group] = await createConfigsForGroups([[{ type: 'way', id: '1' }, { type: 'relation', id: '2' }]]);

        expect(perElement).toHaveBeenCalledTimes(2);
        expect(group.id).toBe('osm-w1-r2');
        expect(group.geojson.features).toHaveLength(2);
    });
});
