import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { withRendererOverrides } from '../renderer-overrides.js';

const { layers } = JSON.parse(readFileSync('config/mapbox.atlas.json', 'utf8'));
const satellite = layers.find(l => l.id === 'satellite');

describe('withRendererOverrides', () => {
    it('keeps the config as authored under Mapbox GL JS', () => {
        expect(withRendererOverrides(satellite, 'mapbox')).toBe(satellite);
    });

    it('returns a config without overrides unchanged under MapLibre', () => {
        const config = { type: 'tms', url: 'https://example.com/{z}/{x}/{y}.png' };
        expect(withRendererOverrides(config, 'maplibre')).toBe(config);
    });

    it('takes satellite tiles and credit from MapTiler under MapLibre', () => {
        const config = withRendererOverrides(satellite, 'maplibre');
        expect(config.url).toMatch(/^https:\/\/api\.maptiler\.com\//);
        expect(config.attribution).toContain('MapTiler');
        expect(config.tileSize).toBe(512);
        expect(satellite.url).toBe('mapbox://mapbox.satellite');
    });
});
