import { describe, it, expect, beforeEach } from 'vitest';
import { atlasPlaces } from '../footer/atlas-places.js';

const point = (name, extra = {}) => ({ type: 'Feature', properties: { name, ...extra }, geometry: { type: 'Point', coordinates: [73.8, 15.4] } });

describe('atlasPlaces', () => {
    beforeEach(() => {
        globalThis.window = { layerRegistry: {
            getAtlasMetadata: () => ({
                geojson: { features: [
                    { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[0, 0]]] } },
                    point('Vasco da Gama', { zoom: 15 }), point(''), { ...point('Bad'), geometry: { type: 'Point', coordinates: ['x', 1] } }
                ] }
            })
        } };
    });
    it('lists named Point features only', () => {
        const places = atlasPlaces('goa');
        expect(places).toHaveLength(1);
        expect(places[0]).toMatchObject({ id: 'Vasco_da_Gama', name: 'Vasco da Gama', zoom: 15, lng: 73.8, lat: 15.4 });
    });
});
