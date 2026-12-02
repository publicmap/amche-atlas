// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { isGeeAppUrl, geeAppDescribeUrl } from '../gee-app.js';
import { detectLayerSourceType } from '../layer-source-resolver.js';

describe('gee-app', () => {
    it('recognises Earth Engine app links', () => {
        expect(isGeeAppUrl('https://hydrosense.users.earthengine.app/view/bioclim-atlas-india')).toBe(true);
        expect(isGeeAppUrl('https://evil.example.com/view/x')).toBe(false);
        expect(isGeeAppUrl('http://a.users.earthengine.app/view/x')).toBe(false);
        expect(detectLayerSourceType('https://hydrosense.users.earthengine.app/view/bioclim-atlas-india')).toBe('gee-app');
    });
    it('encodes params in the describe url', () => {
        const u = new URL(geeAppDescribeUrl({ url: 'https://a.users.earthengine.app/view/x', params: { Band: 'b1' } }));
        expect(JSON.parse(u.searchParams.get('params'))).toEqual({ Band: 'b1' });
    });
});

import { buildGeeAppInspectionHTML, buildStyleInspectionHTML, geeAppSummary } from '../style-layer-inspector.js';

describe('gee-app inspection', () => {
    const blocks = [
        { type: 'text', text: 'State: <KARNATAKA>', bold: false, color: null },
        { type: 'table', rows: [[{ text: 'Variable', bold: true }, { text: 'Point' }], [{ text: 'BIO12', bold: true, color: '#c82333' }, { text: '830.01' }]] }
    ];
    it('renders text and tables, escaping values', () => {
        const html = buildGeeAppInspectionHTML(blocks);
        expect(html).toContain('State: &lt;KARNATAKA&gt;');
        expect(html).toContain('<th');
        expect(html).toContain('830.01');
        expect(html).toContain('color:#c82333');
    });
    it('is what the marker flyout shows for such a feature', () => {
        expect(buildStyleInspectionHTML({ customHTML: '<b>x</b>' })).toBe('<b>x</b>');
    });
});

describe('geeAppSummary', () => {
    it('leads with the highlighted row, else the first line', () => {
        const table = { type: 'table', rows: [[{ text: 'Var', bold: true }, { text: 'Point', bold: true }], [{ text: 'BIO1' }, { text: '1' }], [{ text: 'BIO12', bold: true }, { text: '830.01' }]] };
        expect(geeAppSummary([{ type: 'text', text: 'Coordinates' }, table])).toBe('830.01 · BIO12');
        expect(geeAppSummary([{ type: 'text', text: 'Coordinates' }])).toBe('Coordinates');
    });
    it('reports an app error as no data', () => {
        expect(geeAppSummary([{ type: 'text', text: "Error: Element.toDictionary: Parameter 'element' is required" }])).toBe('No data at this location');
    });
});

describe('gee-app inspection legend', () => {
    const blocks = [{ type: 'text', text: 'Coordinates' }];
    it('shows an html legend above the values', () => {
        const html = buildGeeAppInspectionHTML(blocks, '<div><b>Landslide Class</b></div>');
        expect(html.indexOf('Landslide Class')).toBeGreaterThan(-1);
        expect(html.indexOf('Landslide Class')).toBeLessThan(html.indexOf('Coordinates'));
    });
    it('shows an image legend and none when there is no legend', () => {
        expect(buildGeeAppInspectionHTML(blocks, 'assets/legend.png')).toContain('<img src="assets/legend.png"');
        expect(buildGeeAppInspectionHTML(blocks)).not.toContain('gee-app-legend');
    });
});
