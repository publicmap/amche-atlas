import { describe, it, expect, vi } from 'vitest';
import { atlasOutsideView, moveToAtlasIfOutside } from '../atlas-view.js';

const map = (extra = {}) => ({
    getBounds: () => ({ getWest: () => 73.7, getEast: () => 73.9, getSouth: () => 15.4, getNorth: () => 15.6 }),
    getBearing: () => 30, getPitch: () => 40, flyTo: vi.fn(), fitBounds: vi.fn(), easeTo: vi.fn(), ...extra
});

describe('moveToAtlasIfOutside', () => {
    it('is outside only when the boxes do not overlap', () => {
        expect(atlasOutsideView(map(), [72, 18, 73, 19])).toBe(true);
        expect(atlasOutsideView(map(), [73.6, 15.0, 74.4, 15.8])).toBe(false);
        expect(atlasOutsideView(map(), null)).toBe(false);
    });
    it('flies to the atlas view, else fits its extent', () => {
        const m = map();
        expect(moveToAtlasIfOutside(m, { bbox: [72, 18, 73, 19], map: { center: [72.5, 18.5], zoom: 10 } })).toBe(true);
        expect(m.flyTo).toHaveBeenCalledWith(expect.objectContaining({ center: [72.5, 18.5], zoom: 10 }));
        const n = map();
        moveToAtlasIfOutside(n, { bbox: [72, 18, 73, 19] });
        expect(n.fitBounds).toHaveBeenCalled();
    });
    it('leaves an overlapping view alone', () => {
        const m = map();
        expect(moveToAtlasIfOutside(m, { bbox: [73.6, 15.0, 74.4, 15.8], map: { center: [73.8, 15.4], zoom: 11 } })).toBe(false);
        expect(m.flyTo).not.toHaveBeenCalled();
    });
    it('resets rotation and pitch for the index atlas, to 0 unless its map sets them', () => {
        const m = map();
        moveToAtlasIfOutside(m, { bbox: [73.6, 15.0, 74.4, 15.8] }, { resetOrientation: true });
        expect(m.easeTo).toHaveBeenCalledWith(expect.objectContaining({ bearing: 0, pitch: 0 }));
        const n = map();
        moveToAtlasIfOutside(n, { bbox: [72, 18, 73, 19], map: { center: [72.5, 18.5], zoom: 3, bearing: 10, pitch: 5 } }, { resetOrientation: true });
        expect(n.flyTo).toHaveBeenCalledWith(expect.objectContaining({ bearing: 10, pitch: 5 }));
    });
});
