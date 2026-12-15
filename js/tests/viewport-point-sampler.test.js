import { describe, it, expect } from 'vitest';
import { sampleViewportPoints } from '../viewport-point-sampler.js';

const feature = (id, x, y) => ({
    type: 'Feature', id, properties: {},
    geometry: { type: 'Point', coordinates: [x, y] }
});

const map = {
    getCanvas: () => ({ clientWidth: 1200, clientHeight: 900 }),
    project: ([x, y]) => ({ x, y })
};

describe('screen-space overview sampling', () => {
    it('keeps a representative per occupied cell instead of letting a dense cluster dominate', () => {
        const cluster = Array.from({ length: 200 }, (_, i) => feature(i, 1 + i % 50, 1 + i % 50));
        const scattered = [feature(1000, 150, 150), feature(1001, 450, 450), feature(1002, 900, 750)];
        const result = sampleViewportPoints([...cluster, ...scattered], map);
        expect(result).toHaveLength(4);
        expect(result.map(f => f.id)).toEqual(expect.arrayContaining([1000, 1001, 1002]));
    });

    it('keeps the original feature and coordinates, choosing the closest point to the cell center', () => {
        const corner = feature(1, 1, 1);
        const center = feature(2, 30, 30);
        expect(sampleViewportPoints([corner, center], map)).toEqual([center]);
    });

    it('keeps the lowest priority value per cell over closer or previously shown points', () => {
        const ranked = (id, x, y, rank) => ({ ...feature(id, x, y), properties: { rank } });
        const obscure = ranked(1, 30, 30, 40);
        const airport = ranked(2, 2, 2, 1);
        const unranked = ranked(3, 31, 31, undefined);
        expect(sampleViewportPoints([obscure, airport, unranked], map, { priority: 'rank', previousIds: new Set(['1']) }))
            .toEqual([airport]);
        expect(sampleViewportPoints([obscure, airport], map)).toEqual([obscure]);
    });

    it('fills the displayed-point cap in priority order', () => {
        const features = [30, 90, 150].map((x, i) => ({ ...feature(i, x, 30), properties: { rank: 3 - i } }));
        expect(sampleViewportPoints(features, map, { priority: 'rank', maxFeatures: 2 }).map(f => f.id)).toEqual([2, 1]);
    });

    it('excludes offscreen and invalid points', () => {
        const visible = feature(1, 30, 30);
        const result = sampleViewportPoints([
            visible, feature(2, -1, 30), feature(3, 1200, 30),
            feature(4, 30, 900), feature(5, NaN, 30)
        ], map);
        expect(result).toEqual([visible]);
    });

    it('enforces the displayed-point budget without adding points or requests', () => {
        const features = Array.from({ length: 300 }, (_, i) =>
            feature(i, (i % 20) * 60 + 30, Math.floor(i / 20) * 60 + 30));
        const result = sampleViewportPoints(features, map, { spacing: 60, maxFeatures: 100 });
        expect(result).toHaveLength(100);
        expect(result.every(f => features.includes(f))).toBe(true);
        expect(result.some(f => f.geometry.coordinates[1] > 800)).toBe(true);
    });

    it('reveals more cached candidates as points move apart on zoom-in', () => {
        const features = [feature(1, 10, 10), feature(2, 40, 40)];
        expect(sampleViewportPoints(features, map)).toHaveLength(1);
        const zoomedMap = { ...map, project: ([x, y]) => ({ x: x * 3, y: y * 3 }) };
        expect(sampleViewportPoints(features, zoomedMap)).toHaveLength(2);
    });

    it('does not replace an existing dot with a newly fetched point closer to the cell center', () => {
        const existing = feature(1, 10, 10);
        const newcomer = feature(2, 30, 30);
        const result = sampleViewportPoints([newcomer, existing], map, {
            previousIds: new Set(['1']), preservePrevious: true
        });
        expect(result).toEqual([existing]);
    });

    it('keeps visible previous dots even if moving grid boundaries puts them in the same cell', () => {
        const first = feature(1, 20, 20);
        const second = feature(2, 40, 40);
        const addition = feature(3, 150, 150);
        const result = sampleViewportPoints([first, second, addition], map, {
            previousIds: new Set(['1', '2']), preservePrevious: true
        });
        expect(result).toEqual([first, second, addition]);
    });

    it('can thin previous dots on zoom-out and still enforces the total budget', () => {
        const first = feature(1, 20, 20);
        const second = feature(2, 40, 40);
        const addition = feature(3, 150, 150);
        const previousIds = new Set(['1', '2']);
        expect(sampleViewportPoints([first, second, addition], map, { previousIds })).toHaveLength(2);
        expect(sampleViewportPoints([first, second, addition], map, {
            previousIds, preservePrevious: true, maxFeatures: 2
        })).toEqual([first, second]);
    });
});
