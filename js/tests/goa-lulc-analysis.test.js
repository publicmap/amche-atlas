import { describe, it, expect, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    WORLDCOVER_CLASSES,
    WORLDCOVER_CLASS_CODES,
    GOA_BOUNDS,
    validateCrs,
    validateAndNormalizeGeometry,
    validateUrbanBoundarySchema,
    computePolygonAreaSqKm,
    analyzeUrbanLulc,
    formatSummaryCsv
} from '../../scripts/lulc-goa/lulc-analyzer.mjs';
import { runAnalysisCli } from '../../scripts/lulc-goa/run-analysis.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FIXTURES_DIR = path.resolve(__dirname, '../../data/lulc-goa/fixtures');

const tempDirs = [];

afterEach(() => {
    while (tempDirs.length > 0) {
        const dir = tempDirs.pop();
        fs.rmSync(dir, { recursive: true, force: true });
    }
});

describe('Goa Urban LULC Analysis (Issue #198)', () => {
    describe('ESA WorldCover 2021 v200 taxonomy', () => {
        it('defines all 11 official ESA WorldCover 2021 v200 classes', () => {
            expect(WORLDCOVER_CLASS_CODES).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 95, 100]);
            expect(WORLDCOVER_CLASSES[10].name).toBe('Tree cover');
            expect(WORLDCOVER_CLASSES[50].name).toBe('Built-up');
            expect(WORLDCOVER_CLASSES[95].name).toBe('Mangroves');
        });
    });

    describe('WGS84 geodesic polygon area calculation', () => {
        it('computes accurate area for a known 0.01° × 0.01° Goa polygon (<0.5% vs WGS84/UTM 43N)', () => {
            // At Goa's latitude (15.49°–15.50°N, 73.82°–73.83°E):
            // 0.01° lat ≈ 1.1065 km, 0.01° lon * cos(15.495°) ≈ 1.0728 km
            // Exact WGS84 ellipsoidal area ≈ 1.1870 sq km
            const poly = {
                type: 'Polygon',
                coordinates: [[
                    [73.82, 15.49],
                    [73.83, 15.49],
                    [73.83, 15.50],
                    [73.82, 15.50],
                    [73.82, 15.49]
                ]]
            };

            const areaSqKm = computePolygonAreaSqKm(poly);
            const expectedSqKm = 1.1870;
            const relativeError = Math.abs(areaSqKm - expectedSqKm) / expectedSqKm;

            expect(relativeError).toBeLessThan(0.005);
        });

        it('subtracts interior hole ring area from exterior ring area', () => {
            const outerOnly = {
                type: 'Polygon',
                coordinates: [[
                    [73.80, 15.48],
                    [73.82, 15.48],
                    [73.82, 15.50],
                    [73.80, 15.50],
                    [73.80, 15.48]
                ]]
            };
            const holeOnly = {
                type: 'Polygon',
                coordinates: [[
                    [73.805, 15.485],
                    [73.815, 15.485],
                    [73.815, 15.495],
                    [73.805, 15.495],
                    [73.805, 15.485]
                ]]
            };
            const withHole = {
                type: 'Polygon',
                coordinates: [
                    outerOnly.coordinates[0],
                    holeOnly.coordinates[0]
                ]
            };

            const outerArea = computePolygonAreaSqKm(outerOnly);
            const holeArea = computePolygonAreaSqKm(holeOnly);
            const netArea = computePolygonAreaSqKm(withHole);

            expect(netArea).toBeCloseTo(outerArea - holeArea, 6);
            // Hole is 1/4 of the 0.02° × 0.02° outer square -> net should be ~75% of outer
            expect(netArea / outerArea).toBeCloseTo(0.75, 2);
        });

        it('sums areas across MultiPolygon parts', () => {
            const single = {
                type: 'Polygon',
                coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.81, 15.49], [73.80, 15.49], [73.80, 15.48]]]
            };
            const multi = {
                type: 'MultiPolygon',
                coordinates: [
                    [[[73.80, 15.48], [73.81, 15.48], [73.81, 15.49], [73.80, 15.49], [73.80, 15.48]]],
                    [[[73.82, 15.48], [73.83, 15.48], [73.83, 15.49], [73.82, 15.49], [73.82, 15.48]]]
                ]
            };

            expect(computePolygonAreaSqKm(multi)).toBeCloseTo(computePolygonAreaSqKm(single) * 2, 6);
        });
    });

    describe('CRS and Goa bounds validation', () => {
        it('accepts valid WGS84 coordinates inside Goa bounds', () => {
            const validFc = {
                type: 'FeatureCollection',
                features: [{
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[73.81, 15.48], [73.83, 15.48], [73.83, 15.50], [73.81, 15.50], [73.81, 15.48]]]
                    }
                }]
            };

            const res = validateCrs(validFc);
            expect(res.valid).toBe(true);
            expect(res.crs).toBe('EPSG:4326');
            expect(res.errors).toEqual([]);
            expect(res.bbox).toEqual([73.81, 15.48, 73.83, 15.50]);
        });

        it('rejects projected UTM coordinates cleanly', () => {
            const utmFc = {
                type: 'FeatureCollection',
                crs: { type: 'name', properties: { name: 'urn:ogc:def:crs:EPSG::32643' } },
                features: [{
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[373000, 1712000], [374000, 1712000], [374000, 1713000], [373000, 1713000], [373000, 1712000]]]
                    }
                }]
            };

            const res = validateCrs(utmFc);
            expect(res.valid).toBe(false);
            expect(res.errors.some((e) => /Unsupported CRS/i.test(e))).toBe(true);
            expect(res.errors.some((e) => /projected/i.test(e))).toBe(true);
        });

        it('rejects WGS84 coordinates outside Goa bounds', () => {
            const outsideFc = {
                type: 'FeatureCollection',
                features: [{
                    type: 'Feature',
                    properties: {},
                    geometry: {
                        type: 'Polygon',
                        // Mumbai coordinates — outside Goa bounds
                        coordinates: [[[72.85, 19.05], [72.88, 19.05], [72.88, 19.08], [72.85, 19.08], [72.85, 19.05]]]
                    }
                }]
            };

            const res = validateCrs(outsideFc, { bounds: GOA_BOUNDS });
            expect(res.valid).toBe(false);
            expect(res.errors.some((e) => /outside Goa WGS84 bounds/i.test(e))).toBe(true);
        });
    });

    describe('Geometry validation and repair', () => {
        it('auto-closes an unclosed Polygon ring and flags repaired=true', () => {
            const unclosed = {
                type: 'Polygon',
                coordinates: [[
                    [73.80, 15.48],
                    [73.81, 15.48],
                    [73.81, 15.49],
                    [73.80, 15.49]
                ]]
            };

            const res = validateAndNormalizeGeometry(unclosed);
            expect(res.valid).toBe(true);
            expect(res.repaired).toBe(true);
            expect(res.repairs.length).toBeGreaterThan(0);
            expect(res.geometry.coordinates[0]).toHaveLength(5);
            expect(res.geometry.coordinates[0][4]).toEqual([73.80, 15.48]);
        });

        it('rejects degenerate rings with fewer than 3 distinct positions or non-finite coordinates', () => {
            const tooFew = {
                type: 'Polygon',
                coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.80, 15.48]]]
            };
            const nonFinite = {
                type: 'Polygon',
                coordinates: [[[73.80, 15.48], [NaN, 15.48], [73.81, 15.49], [73.80, 15.48]]]
            };
            const collinear = {
                type: 'Polygon',
                coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.82, 15.48], [73.80, 15.48]]]
            };

            expect(validateAndNormalizeGeometry(tooFew).valid).toBe(false);
            expect(validateAndNormalizeGeometry(nonFinite).valid).toBe(false);
            expect(validateAndNormalizeGeometry(collinear).valid).toBe(false);
        });
    });

    describe('Census 2011 urban schema enforcement (Village Panchayat rejection)', () => {
        it('rejects Village Panchayat boundary datasets', () => {
            const panchayatBoundaries = {
                type: 'FeatureCollection',
                name: 'goa_village_panchayats',
                features: [{
                    type: 'Feature',
                    properties: {
                        vp_code: 'VP-001',
                        panchayat_name: 'Synthetic Village Panchayat',
                        geography_type: 'Village Panchayat'
                    },
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.81, 15.49], [73.80, 15.49], [73.80, 15.48]]]
                    }
                }]
            };

            const check = validateUrbanBoundarySchema(panchayatBoundaries);
            expect(check.valid).toBe(false);
            expect(check.errors.some((e) => /Village Panchayat/i.test(e))).toBe(true);

            const dummyLulc = {
                type: 'FeatureCollection',
                features: [{
                    type: 'Feature',
                    properties: { lulc_class: 50 },
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.81, 15.49], [73.80, 15.49], [73.80, 15.48]]]
                    }
                }]
            };

            expect(() => analyzeUrbanLulc(panchayatBoundaries, dummyLulc)).toThrow(/Village Panchayat/i);
        });

        it('rejects Rural (TRU=Rural) census features when urban units are required', () => {
            const ruralBoundaries = {
                type: 'FeatureCollection',
                features: [{
                    type: 'Feature',
                    properties: {
                        census_2011_code: '626635',
                        name: 'Synthetic Rural Village',
                        TRU: 'Rural'
                    },
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.81, 15.49], [73.80, 15.49], [73.80, 15.48]]]
                    }
                }]
            };

            const check = validateUrbanBoundarySchema(ruralBoundaries);
            expect(check.valid).toBe(false);
            expect(check.errors.some((e) => /TRU=Rural/i.test(e))).toBe(true);
        });
    });

    describe('Overlap detection, deduplication, and nodata handling', () => {
        it('detects overlapping urban polygons and deduplicates Goa-wide LULC totals', () => {
            // Unit A: [73.80..73.82, 15.48..15.49] (width 0.02)
            // Unit B: [73.81..73.83, 15.48..15.49] (width 0.02)
            // Overlap: [73.81..73.82, 15.48..15.49] (width 0.01)
            // Union width: 0.03 (not 0.04!)
            const overlappingBoundaries = {
                type: 'FeatureCollection',
                synthetic: true,
                features: [
                    {
                        type: 'Feature',
                        properties: { census_2011_code: 'SYN-1', name: 'Unit A', TRU: 'Urban', town_type: 'Census Town' },
                        geometry: {
                            type: 'Polygon',
                            coordinates: [[[73.80, 15.48], [73.82, 15.48], [73.82, 15.49], [73.80, 15.49], [73.80, 15.48]]]
                        }
                    },
                    {
                        type: 'Feature',
                        properties: { census_2011_code: 'SYN-2', name: 'Unit B', TRU: 'Urban', town_type: 'Census Town' },
                        geometry: {
                            type: 'Polygon',
                            coordinates: [[[73.81, 15.48], [73.83, 15.48], [73.83, 15.49], [73.81, 15.49], [73.81, 15.48]]]
                        }
                    }
                ]
            };

            const lulc = {
                type: 'FeatureCollection',
                synthetic: true,
                features: [{
                    type: 'Feature',
                    properties: { lulc_class: 50 },
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[73.80, 15.48], [73.83, 15.48], [73.83, 15.49], [73.80, 15.49], [73.80, 15.48]]]
                    }
                }]
            };

            const result = analyzeUrbanLulc(overlappingBoundaries, lulc);
            const expectedUnionArea = computePolygonAreaSqKm(lulc.features[0].geometry);

            expect(result.overlaps.overlapping_pair_count).toBe(1);
            expect(result.overlaps.total_pairwise_overlap_sq_km).toBeGreaterThan(1.0);
            expect(result.units[0].has_overlap).toBe(true);
            expect(result.units[1].has_overlap).toBe(true);

            // Deduplicated Goa-wide Built-up area must match the 0.03° union, NOT the 0.04° raw sum
            expect(result.goa_urban_summary.deduplicated_urban_area_sq_km).toBeCloseTo(expectedUnionArea, 4);
            expect(result.goa_urban_summary.classes[50].area_sq_km).toBeCloseTo(expectedUnionArea, 4);
            expect(result.goa_urban_summary.classes[50].pct_of_classified).toBeCloseTo(100, 2);
        });

        it('tracks nodata (0, null, unknown) separately while classified percentages sum to 100%', () => {
            const boundary = {
                type: 'FeatureCollection',
                synthetic: true,
                features: [{
                    type: 'Feature',
                    properties: { census_2011_code: 'SYN-ND', name: 'Unit NoData', TRU: 'Urban', town_type: 'Statutory Town' },
                    geometry: {
                        type: 'Polygon',
                        coordinates: [[[73.80, 15.48], [73.82, 15.48], [73.82, 15.50], [73.80, 15.50], [73.80, 15.48]]]
                    }
                }]
            };

            // 4 equal quadrants: Tree cover (10), Built-up (50), explicit nodata (0), unknown code (255)
            const lulc = {
                type: 'FeatureCollection',
                synthetic: true,
                features: [
                    {
                        type: 'Feature',
                        properties: { lulc_class: 10 },
                        geometry: { type: 'Polygon', coordinates: [[[73.80, 15.48], [73.81, 15.48], [73.81, 15.49], [73.80, 15.49], [73.80, 15.48]]] }
                    },
                    {
                        type: 'Feature',
                        properties: { lulc_class: 50 },
                        geometry: { type: 'Polygon', coordinates: [[[73.81, 15.48], [73.82, 15.48], [73.82, 15.49], [73.81, 15.49], [73.81, 15.48]]] }
                    },
                    {
                        type: 'Feature',
                        properties: { lulc_class: 0 },
                        geometry: { type: 'Polygon', coordinates: [[[73.80, 15.49], [73.81, 15.49], [73.81, 15.50], [73.80, 15.50], [73.80, 15.49]]] }
                    },
                    {
                        type: 'Feature',
                        properties: { lulc_class: 255 },
                        geometry: { type: 'Polygon', coordinates: [[[73.81, 15.49], [73.82, 15.49], [73.82, 15.50], [73.81, 15.50], [73.81, 15.49]]] }
                    }
                ]
            };

            const result = analyzeUrbanLulc(boundary, lulc);
            const summary = result.goa_urban_summary;

            expect(summary.unknown_class_codes).toEqual([255]);
            expect(summary.nodata_pct_of_urban).toBeCloseTo(50, 0);
            expect(summary.classes[10].pct_of_classified).toBeCloseTo(50, 1);
            expect(summary.classes[50].pct_of_classified).toBeCloseTo(50, 1);

            const pctSum = WORLDCOVER_CLASS_CODES.reduce(
                (acc, code) => acc + summary.classes[code].pct_of_classified,
                0
            );
            expect(pctSum).toBeCloseTo(100, 2);
        });
    });

    describe('End-to-end CLI execution on synthetic fixtures', () => {
        it('produces valid summary.json and summary.csv from synthetic fixtures', () => {
            const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'goa-lulc-test-'));
            tempDirs.push(outDir);

            const boundariesPath = path.join(FIXTURES_DIR, 'synthetic-urban-wards.geojson');
            const lulcPath = path.join(FIXTURES_DIR, 'synthetic-lulc-grid.geojson');

            const outcome = runAnalysisCli([
                '--boundaries', boundariesPath,
                '--lulc', lulcPath,
                '--output-dir', outDir
            ]);

            expect(outcome.exitCode).toBe(0);
            expect(fs.existsSync(outcome.jsonPath)).toBe(true);
            expect(fs.existsSync(outcome.csvPath)).toBe(true);

            const summaryJson = JSON.parse(fs.readFileSync(outcome.jsonPath, 'utf8'));
            expect(summaryJson.metadata.synthetic).toBe(true);
            expect(summaryJson.metadata.crs).toBe('EPSG:4326');
            expect(summaryJson.goa_urban_summary.unit_count).toBe(2);
            expect(summaryJson.overlaps.overlapping_pair_count).toBe(0);

            // Classified percentages across all 11 ESA WorldCover classes must sum to 100%
            const pctSum = WORLDCOVER_CLASS_CODES.reduce(
                (acc, code) => acc + summaryJson.goa_urban_summary.classes[code].pct_of_classified,
                0
            );
            expect(pctSum).toBeCloseTo(100, 2);

            // 1 of 8 equal cells is nodata (0) -> ~12.5% nodata
            expect(summaryJson.goa_urban_summary.nodata_pct_of_urban).toBeCloseTo(12.5, 0);

            // Verify CSV structure: header + 2 unit rows + GOA_URBAN_TOTAL row = 4 non-empty lines
            const csvText = fs.readFileSync(outcome.csvPath, 'utf8');
            const csvLines = csvText.trim().split('\n');
            expect(csvLines).toHaveLength(4);
            expect(csvLines[0]).toContain('wc_50_built_up_sq_km');
            expect(csvLines[0]).toContain('wc_95_mangroves_pct');
            expect(csvLines[3]).toContain('GOA_URBAN_TOTAL');

            // Also verify direct formatter matches written CSV
            expect(formatSummaryCsv(summaryJson)).toBe(csvText);
        });
    });
});
