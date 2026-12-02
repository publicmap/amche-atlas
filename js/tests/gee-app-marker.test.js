// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';

const { MapMarkerManager } = await import('../map-marker-manager.js');
const { buildGeeAppInspectionHTML } = await import('../style-layer-inspector.js');

describe('gee-app marker row', () => {
    it('opens with the app table in its details', () => {
        const layer = { id: 'bio', type: 'gee-app', title: 'Bio' };
        const manager = Object.create(MapMarkerManager.prototype);
        manager._isTouch = false;
        manager._markers = new Map();
        manager._selectedBadges = new Set();
        manager._stateManager = { getLayerConfig: () => layer, _suppressClickUntil: 0 };
        manager._getAllActiveLayersInInspectorOrder = () => [layer];
        manager._map = { getLayer: () => null, project: () => ({ x: 0, y: 0 }) };

        const blocks = [
            { type: 'text', text: 'Coordinates: 1, 2', bold: false },
            { type: 'table', rows: [[{ text: 'Var', bold: true }, { text: 'Point' }], [{ text: 'BIO1' }, { text: '24.65' }]] }
        ];
        const lngLat = { lng: 74.4, lat: 16.2 };
        const f = {
            layerId: 'bio', featureId: 'Coordinates: 1, 2', feature: { properties: {} }, lngLat,
            isStyleInspection: true, styleTitle: 'Bio', customHTML: buildGeeAppInspectionHTML(blocks)
        };
        const host = document.createElement('div');
        document.body.appendChild(host);
        host.innerHTML = manager._buildMarkerSummaryHTML([f], lngLat);
        manager._attachMarkerSummaryHandlers(host, [f], lngLat);

        host.querySelector('.marker-summary-chip').dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const details = host.querySelector('.marker-summary-details');
        expect(details.style.display).toBe('block');
        expect(details.textContent).toContain('24.65');
    });
});

describe('layer row in a marker chip', () => {
    it('holds no button, even for a layer with unsaved changes', () => {
        const layer = { id: 'x', type: 'tms', url: 'https://example.com/{z}/{x}/{y}.png', title: 'X', opacity: 0.5 };
        const manager = Object.create(MapMarkerManager.prototype);
        manager._stateManager = { getLayerConfig: () => layer };
        const host = document.createElement('div');
        host.innerHTML = manager._buildChipLayerRowHTML('x');
        expect(host.querySelector('.marker-layer-info-row')).not.toBeNull();
        expect(host.querySelector('button, .layer-change-badge')).toBeNull();
    });
});

describe('thumbnail of a layer that answers for itself', () => {
    it('shows the layer\'s tiles around the clicked point', async () => {
        const { FeatureThumbnail } = await import('../feature-thumbnail.js');
        const lngLat = { lng: 77.6, lat: 13 };
        const tiles = [{ url: 'https://example.com/6/43/28.png', left: -5, top: -9, width: 40 }];
        const box = FeatureThumbnail.generate({ layerId: 'x', lngLat, showsRaster: true, feature: { properties: {} } }, null, 28, { lngLat, tiles });
        expect(box.querySelector('img').getAttribute('src')).toBe('https://example.com/6/43/28.png');
        expect(box.querySelector('.feature-thumbnail-locator')).not.toBeNull();
    });
});
