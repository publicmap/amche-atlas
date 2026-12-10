import { describe, it, expect } from 'vitest';
import { parseView, parseCamera, placeSlug } from '../footer/place-view.js';

globalThis.location = { host: 'localhost:4035', origin: 'http://localhost:4035', pathname: '/' };

describe('place view', () => {
    it('slugs names', () => expect(placeSlug('Butani Slope')).toBe('butani-slope'));
    it('reads a camera hash', () => {
        expect(parseCamera('#17.83/15.398545/73.889709/-130.9/44')).toEqual({ center: [73.889709, 15.398545], zoom: 17.83, bearing: -130.9, pitch: 44 });
        expect(parseCamera('#panaji')).toBeNull();
    });
    it('reads a bare or full app link', () => {
        const bare = parseView('layers=a,b#14/15/73', 'goa');
        expect(bare.params.get('layers')).toBe('a,b');
        expect(bare.camera.zoom).toBe(14);
        const query = parseView('?atlas=goa&terrain=1.5&markers=M(73.1,15.2,@5x-8)#17/15/73/10/40', 'goa');
        expect(query.params.has('atlas')).toBe(false);
        expect(query.params.get('markers')).toBe('M(73.1,15.2,@5x-8)');
        expect(parseView('http://localhost:4035/?layers=x', 'goa').params.get('layers')).toBe('x');
    });
    it('opens other atlases and sites as links', () => {
        expect(parseView('?atlas=index&layers=x', 'goa').href).toContain('atlas=index');
        expect(parseView('https://example.org/map', 'goa').href).toBe('https://example.org/map');
    });
});
