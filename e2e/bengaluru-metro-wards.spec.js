const { test, expect } = require('@playwright/test');

const WARDS_URL = 'https://lmo0317.github.io/modumath-probability-lab/bengaluru-metro-wards/wards.geojson';

test.describe('Bengaluru Metro Station Ward Layer (#252)', () => {
    test('loads Bengaluru atlas, toggles layer, displays legend, and inspects wards', async ({ page }) => {
        const errors = [];
        const failedLocalRequests = [];

        page.on('console', (msg) => {
            if (msg.type() === 'error') {
                const text = msg.text();
                if (text.includes('Failed to fetch') && (text.includes('api.mapbox.com') || text.includes('mapbox-gl'))) {
                    return;
                }
                errors.push(`Console error: ${text}`);
            }
        });

        page.on('pageerror', (err) => {
            if (err.message.includes('Failed to fetch') && (err.message.includes('api.mapbox.com') || err.message.includes('mapbox-gl'))) {
                return;
            }
            errors.push(`Page error: ${err.message}`);
        });

        page.on('response', (res) => {
            const url = res.url();
            if (url.startsWith('http://localhost:4035') && res.status() >= 400) {
                failedLocalRequests.push(`${res.status()} ${url}`);
            }
        });

        const wardsResponsePromise = page.waitForResponse(
            (res) => res.url() === WARDS_URL && res.status() === 200,
            { timeout: 30000 }
        );

        await page.goto('/?atlas=bengaluru', { waitUntil: 'domcontentloaded' });

        await expect.poll(async () => {
            return await page.evaluate(() => Boolean(window.map && window.layerControl && window.stateManager));
        }, { timeout: 20000 }).toBe(true);

        // Enable the layer and verify wards.geojson loads with all 369 features
        await page.evaluate(() => {
            const idx = window.layerControl._state.groups.findIndex((g) => g.id === 'bengaluru-metro-wards');
            return window.layerControl._toggleLayerGroup(idx, true);
        });

        const wardsResponse = await wardsResponsePromise;
        const wardsJson = await wardsResponse.json();
        expect(wardsJson.type).toBe('FeatureCollection');
        expect(wardsJson.features).toHaveLength(369);
        expect(wardsJson.features.filter((f) => f.properties.station_points >= 1)).toHaveLength(59);
        expect(wardsJson.features.filter((f) => f.properties.station_points === 0)).toHaveLength(310);

        // Verify Mapbox GL source and layers exist
        await expect.poll(async () => {
            return await page.evaluate(() => {
                const m = window.map;
                if (!m || !m.getSource('geojson-bengaluru-metro-wards')) return null;
                return {
                    fill: !!m.getLayer('geojson-bengaluru-metro-wards-fill'),
                    line: !!m.getLayer('geojson-bengaluru-metro-wards-line'),
                    symbol: !!m.getLayer('geojson-bengaluru-metro-wards-symbol')
                };
            });
        }, { timeout: 20000 }).toEqual({ fill: true, line: true, symbol: true });

        // Disable and re-enable layer to verify toggle behavior
        await page.evaluate(() => {
            const idx = window.layerControl._state.groups.findIndex((g) => g.id === 'bengaluru-metro-wards');
            return window.layerControl._toggleLayerGroup(idx, false);
        });
        await expect.poll(async () => {
            return await page.evaluate(() => window.map?.getLayoutProperty('geojson-bengaluru-metro-wards-fill', 'visibility'));
        }).toBe('none');

        await page.evaluate(() => {
            const idx = window.layerControl._state.groups.findIndex((g) => g.id === 'bengaluru-metro-wards');
            return window.layerControl._toggleLayerGroup(idx, true);
        });
        await expect.poll(async () => {
            return await page.evaluate(() => window.map?.getLayoutProperty('geojson-bengaluru-metro-wards-fill', 'visibility'));
        }).toBe('visible');

        // Select a ward with stations and a 0-station ward to verify popup attributes
        const sampleWards = wardsJson.features.reduce((acc, f) => {
            if (!acc.withStations && f.properties.station_points === 3) acc.withStations = f;
            if (!acc.zeroStations && f.properties.station_points === 0) acc.zeroStations = f;
            return acc;
        }, {});

        const getRingCenter = (feature) => {
            const ring = feature.geometry.type === 'Polygon'
                ? feature.geometry.coordinates[0]
                : feature.geometry.coordinates[0][0];
            const sum = ring.reduce(([ax, ay], [x, y]) => [ax + x, ay + y], [0, 0]);
            return { lng: sum[0] / ring.length, lat: sum[1] / ring.length };
        };

        for (const [label, feature] of [['multi', sampleWards.withStations], ['zero', sampleWards.zeroStations]]) {
            const center = getRingCenter(feature);
            await page.evaluate(({ feat, lngLat }) => {
                window.stateManager.clearAllSelections();
                window.stateManager.handleFeatureClicks([{
                    feature: feat,
                    layerId: 'bengaluru-metro-wards',
                    lngLat
                }], lngLat);
            }, { feat: feature, lngLat: center });

            const badge = page.locator('.feature-badge').first();
            await expect(badge, `Expected popup badge for ${label} ward`).toBeVisible({ timeout: 10000 });
            await badge.click();
            const detailsText = await badge.innerText();
            expect(detailsText).toContain(feature.properties.ward_name);
            expect(detailsText).toContain(feature.properties.ward_name_kn);
            expect(detailsText).toContain(feature.properties.corporation);
            expect(detailsText).toContain(String(feature.properties.ward_no));
            expect(detailsText).toContain(String(feature.properties.station_points));
        }

        // Open Map Inspector and verify the active layer card is visible
        await page.locator('button[aria-label="Map Inspector"]').click();
        const inspectorFrame = page.frameLocator('iframe[src*="map-inspector.html"]');
        const layerCard = inspectorFrame.locator('.layer-card[data-layer-id="bengaluru-metro-wards"]').first();
        await expect(layerCard).toBeVisible({ timeout: 20000 });

        // Verify legend SVG loads in map-information.html
        const layerConfig = await page.evaluate(() => {
            const group = window.layerControl._state.groups.find((g) => g.id === 'bengaluru-metro-wards');
            return group ? {
                id: group.id,
                title: group.title,
                type: group.type,
                legendImage: group.legendImage,
                attribution: group.attribution,
                style: group.style
            } : null;
        });
        expect(layerConfig).not.toBeNull();
        await page.goto(`/map-information.html?layer=${encodeURIComponent(JSON.stringify(layerConfig))}`, { waitUntil: 'domcontentloaded' });
        const legendImg = page.locator('img[alt="Legend"]');
        await expect(legendImg).toBeVisible({ timeout: 10000 });
        await expect.poll(async () => {
            return await legendImg.evaluate((img) => img.complete && img.naturalWidth > 0);
        }).toBe(true);

        expect(failedLocalRequests).toEqual([]);
        expect(errors).toEqual([]);
    });
});
