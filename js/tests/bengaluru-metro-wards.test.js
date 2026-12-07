import { describe, it, expect, beforeAll } from 'vitest';
import fs from 'fs';
import path from 'path';
import { ConfigManager } from '../config-manager.js';
import { FeatureDisplayRenderer } from '../feature-display-renderer.js';

describe('Bengaluru Metro Station Ward Layer (#252)', () => {
    let bengaluruConfig;
    let metroLayer;

    beforeAll(() => {
        const configPath = path.resolve(process.cwd(), 'config/bengaluru.atlas.json');
        bengaluruConfig = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        metroLayer = bengaluruConfig.layers.find((layer) => layer.id === 'bengaluru-metro-wards');
    });

    it('registers bengaluru-metro-wards without removing existing Bengaluru layers', () => {
        const layerIds = bengaluruConfig.layers.map((layer) => layer.id);
        expect(layerIds).toContain('bengaluru-metro-wards');
        expect(layerIds).toContain('gba-zones');
        expect(layerIds).toContain('2015-rmp-plu');
        expect(layerIds).toContain('1965-tourist-map');
        expect(layerIds).toContain('1940-survey');

        expect(metroLayer).toBeDefined();
        expect(metroLayer.type).toBe('geojson');
        expect(metroLayer.url).toBe('https://lmo0317.github.io/modumath-probability-lab/bengaluru-metro-wards/wards.geojson');
        expect(metroLayer.initiallyChecked).toBe(false);

        const validation = ConfigManager.validateLayerConfig(metroLayer);
        expect(validation.valid).toBe(true);
        expect(validation.errors).toHaveLength(0);
    });

    it('styles all four station_points classes (0, 1, 2, 3) with distinct colors', () => {
        const fillColor = metroLayer.style['fill-color'];
        expect(Array.isArray(fillColor)).toBe(true);
        expect(fillColor[0]).toBe('match');
        expect(fillColor[1]).toEqual(['get', 'station_points']);

        const classColors = new Map();
        for (let i = 2; i < fillColor.length - 1; i += 2) {
            classColors.set(fillColor[i], fillColor[i + 1]);
        }

        expect(Array.from(classColors.keys()).sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
        expect(new Set(classColors.values()).size).toBe(4);
    });

    it('configures inspect fields and unique inspect.id for English/Kannada ward popups', () => {
        expect(metroLayer.inspect).toBeDefined();
        expect(metroLayer.inspect.id).toBe('ward_name');
        expect(metroLayer.inspect.label).toBe('ward_name');
        expect(metroLayer.inspect.fields).toEqual([
            'ward_name',
            'ward_name_kn',
            'corporation',
            'ward_no',
            'station_points'
        ]);
        expect(metroLayer.inspect.fieldTitles).toHaveLength(metroLayer.inspect.fields.length);
    });

    it('references an existing legend SVG with all four station categories', () => {
        expect(metroLayer.legendImage).toBe('assets/map-layers/bengaluru/bengaluru-metro-wards-legend.svg');
        const legendPath = path.resolve(process.cwd(), metroLayer.legendImage);
        expect(fs.existsSync(legendPath)).toBe(true);

        const svg = fs.readFileSync(legendPath, 'utf8');
        expect(svg).toContain('0 stations');
        expect(svg).toContain('1 station');
        expect(svg).toContain('2 stations');
        expect(svg).toContain('3 stations');
        expect(svg).toContain('#e1e8e4');
        expect(svg).toContain('#87c8bf');
        expect(svg).toContain('#328d91');
        expect(svg).toContain('#14495b');
    });

    it('includes required ODbL 1.0, OpenStreetMap, OpenCity/Oorvani, and ModuMath attribution', () => {
        expect(metroLayer.attribution).toContain('ModuMath');
        expect(metroLayer.attribution).toContain('OpenStreetMap');
        expect(metroLayer.attribution).toContain('OpenCity / Oorvani Foundation');
        expect(metroLayer.attribution).toContain('bharatlas');
        expect(metroLayer.attribution).toContain('ODbL 1.0');
    });

    it('renders English, Kannada, corporation, ward number, and station_points including 0', () => {
        const zeroStationHtml = FeatureDisplayRenderer.renderFeatureDetails({
            feature: {
                properties: {
                    corporation: 'Central',
                    ward_no: 1,
                    ward_name: 'Ramaswamy Palya',
                    ward_name_kn: 'ರಾಮಸ್ವಾಮಿ ಪಾಳ್ಯ',
                    station_points: 0
                }
            },
            featureId: 'feature-Ramaswamy Palya',
            layerConfig: metroLayer,
            isExpanded: true
        });

        expect(zeroStationHtml).toContain('Ramaswamy Palya');
        expect(zeroStationHtml).toContain('ರಾಮಸ್ವಾಮಿ ಪಾಳ್ಯ');
        expect(zeroStationHtml).toContain('Central');
        expect(zeroStationHtml).toContain('Metro Stations');
        expect(zeroStationHtml).toContain('>0<');

        const multiStationHtml = FeatureDisplayRenderer.renderFeatureDetails({
            feature: {
                properties: {
                    corporation: 'East',
                    ward_no: 30,
                    ward_name: 'Belathur',
                    ward_name_kn: 'ಬೆಳತ್ತೂರ್',
                    station_points: 3
                }
            },
            featureId: 'feature-Belathur',
            layerConfig: metroLayer,
            isExpanded: true
        });

        expect(multiStationHtml).toContain('Belathur');
        expect(multiStationHtml).toContain('ಬೆಳತ್ತೂರ್');
        expect(multiStationHtml).toContain('East');
        expect(multiStationHtml).toContain('>30<');
        expect(multiStationHtml).toContain('>3<');
    });
});
