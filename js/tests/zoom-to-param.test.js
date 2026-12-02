// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { ZoomToParam } from '../zoom-to-param.js';

const registry = {
    getLayer: (id) => (id === 'osm-way-1362344417' ? { id, bbox: '73.8,15.4,73.9,15.5' } : null)
};

describe('ZoomToParam OSM shorthand', () => {
    it('resolves an osm() layer by its compact shorthand', () => {
        expect(ZoomToParam.resolveBbox('osm(w1362344417)', registry)).toEqual([73.8, 15.4, 73.9, 15.5]);
    });

    it('resolves an osm() layer by its long shorthand', () => {
        expect(ZoomToParam.resolveBbox('osm(way/1362344417)', registry)).toEqual([73.8, 15.4, 73.9, 15.5]);
    });

    it('still resolves the plain layer id', () => {
        expect(ZoomToParam.resolveBbox('osm-way-1362344417', registry)).toEqual([73.8, 15.4, 73.9, 15.5]);
    });

    it('leaves non-OSM ids untouched', () => {
        expect(ZoomToParam.layerIdFor('goa-plots')).toBe('goa-plots');
    });

    it('writes an osm() layer as its compact shorthand', () => {
        expect(ZoomToParam.paramFor('osm-way-1362344417')).toBe('osm(w1362344417)');
        expect(ZoomToParam.paramFor('goa-plots')).toBe('goa-plots');
    });

    it('writes the exact osm() entry used in ?layers= when the layer is on the map', () => {
        window.layerControl = { _state: { groups: [{ id: 'osm-way-1362344417', _originalJson: 'osm(way/1362344417)' }] } };
        try {
            expect(ZoomToParam.buildUrl('osm-way-1362344417', { origin: 'https://amche.in', pathname: '/', search: '?layers=osm(way/1362344417)' }))
                .toBe('https://amche.in/?layers=osm(way/1362344417)&zoomTo=osm(way/1362344417)');
        } finally {
            delete window.layerControl;
        }
    });

    it('reads and writes a group of OSM elements', () => {
        expect(ZoomToParam.layerIdFor('osm(w1,relation/2)')).toBe('osm-w1-r2');
        expect(ZoomToParam.paramFor('osm-w1-r2')).toBe('osm(w1,r2)');
        expect(ZoomToParam.buildUrl('osm-w1-r2', { origin: 'https://amche.in', pathname: '/', search: '' }))
            .toBe('https://amche.in/?zoomTo=osm(w1,r2)');
    });
});
