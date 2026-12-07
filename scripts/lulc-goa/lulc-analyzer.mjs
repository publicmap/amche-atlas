/**
 * Goa Urban LULC Analysis Engine (Issue #198)
 *
 * Pure ES-module, zero-dependency geospatial overlay and Land Use / Land Cover
 * (LULC) area estimator designed for overlaying Census of India 2011 Goa urban
 * census-village / census-town boundaries (14 Statutory Towns + 56 Census Towns)
 * against ESA WorldCover 10m 2021 v200 (or Dynamic World) classified polygons
 * or raster-cell grids.
 *
 * All geometry operations use WGS84 (EPSG:4326) lon/lat coordinates and
 * WGS84 ellipsoidal authalic equal-area integration (<0.1% error vs EPSG:32643).
 */

/**
 * Official ESA WorldCover 10m 2021 v200 class taxonomy (CC-BY-4.0).
 * Reference: Zanaga et al. (2022), ESA WorldCover 10 m 2021 v200.
 */
export const WORLDCOVER_CLASSES = Object.freeze({
    10: { code: 10, name: 'Tree cover', slug: 'tree_cover', color: '#006400' },
    20: { code: 20, name: 'Shrubland', slug: 'shrubland', color: '#ffbb22' },
    30: { code: 30, name: 'Grassland', slug: 'grassland', color: '#ffff4c' },
    40: { code: 40, name: 'Cropland', slug: 'cropland', color: '#f096ff' },
    50: { code: 50, name: 'Built-up', slug: 'built_up', color: '#fa0000' },
    60: { code: 60, name: 'Bare / sparse vegetation', slug: 'bare_sparse_vegetation', color: '#b4b4b4' },
    70: { code: 70, name: 'Snow and ice', slug: 'snow_and_ice', color: '#f0f0f0' },
    80: { code: 80, name: 'Permanent water bodies', slug: 'permanent_water_bodies', color: '#0064c8' },
    90: { code: 90, name: 'Herbaceous wetland', slug: 'herbaceous_wetland', color: '#0096a0' },
    95: { code: 95, name: 'Mangroves', slug: 'mangroves', color: '#00cf75' },
    100: { code: 100, name: 'Moss and lichen', slug: 'moss_and_lichen', color: '#fae6a0' }
});

export const WORLDCOVER_CLASS_CODES = Object.freeze(
    Object.keys(WORLDCOVER_CLASSES).map(Number).sort((a, b) => a - b)
);

/**
 * Geographic bounding box for Goa in WGS84 (EPSG:4326).
 */
export const GOA_BOUNDS = Object.freeze({
    minLon: 73.6,
    maxLon: 74.4,
    minLat: 14.8,
    maxLat: 15.9
});

// WGS84 ellipsoid constants for equal-area authalic latitude projection
const WGS84_A = 6378137.0;
const WGS84_F = 1 / 298.257223563;
const WGS84_E2 = 2 * WGS84_F - WGS84_F * WGS84_F;
const WGS84_E = Math.sqrt(WGS84_E2);
const WGS84_AUTHALIC_RADIUS_M = 6371007.180918474; // R_q for WGS84
const DEG_TO_RAD = Math.PI / 180;
const SQ_M_PER_SQ_KM = 1e6;

function authalicQ(latRad) {
    const sinLat = Math.sin(latRad);
    const eSin = WGS84_E * sinLat;
    return (1 - WGS84_E2) * (
        sinLat / (1 - eSin * eSin) -
        (1 / (2 * WGS84_E)) * Math.log((1 - eSin) / (1 + eSin))
    );
}

const AUTHALIC_Q_POLE = authalicQ(Math.PI / 2);

function sinAuthalicLat(latDeg) {
    const latRad = latDeg * DEG_TO_RAD;
    return authalicQ(latRad) / AUTHALIC_Q_POLE;
}

/**
 * Compute geodesic equal-area of a single closed ring in square meters
 * using the Chamberlain-Duquette formula on the WGS84 authalic sphere.
 *
 * @param {Array<[number, number]>} ring - Closed ring of [lon, lat] positions
 * @returns {number} Unsigned area in square meters
 */
function computeRingAreaSqMeters(ring) {
    if (!Array.isArray(ring) || ring.length < 4) {
        return 0;
    }
    const n = ring.length - 1; // exclude duplicate closing vertex
    if (n < 3) {
        return 0;
    }
    let sum = 0;
    for (let i = 0; i < n; i++) {
        const prev = ring[(i - 1 + n) % n];
        const curr = ring[i];
        const next = ring[(i + 1) % n];
        const lonDiffRad = (next[0] - prev[0]) * DEG_TO_RAD;
        sum += lonDiffRad * sinAuthalicLat(curr[1]);
    }
    return Math.abs(sum) * (WGS84_AUTHALIC_RADIUS_M * WGS84_AUTHALIC_RADIUS_M) / 2;
}

/**
 * Compute geodesic equal-area of a GeoJSON Polygon or MultiPolygon in sq km,
 * properly subtracting interior hole rings.
 *
 * @param {object} geometry - GeoJSON Polygon or MultiPolygon
 * @returns {number} Area in square kilometers
 */
export function computePolygonAreaSqKm(geometry) {
    if (!geometry || typeof geometry !== 'object') {
        throw new Error('Geometry must be a valid GeoJSON Polygon or MultiPolygon object');
    }

    const polygonAreaSqM = (rings) => {
        if (!Array.isArray(rings) || rings.length === 0) {
            return 0;
        }
        const outerArea = computeRingAreaSqMeters(rings[0]);
        let holeArea = 0;
        for (let i = 1; i < rings.length; i++) {
            holeArea += computeRingAreaSqMeters(rings[i]);
        }
        return Math.max(0, outerArea - holeArea);
    };

    if (geometry.type === 'Polygon') {
        return polygonAreaSqM(geometry.coordinates) / SQ_M_PER_SQ_KM;
    }

    if (geometry.type === 'MultiPolygon') {
        let totalSqM = 0;
        for (const polyCoords of geometry.coordinates) {
            totalSqM += polygonAreaSqM(polyCoords);
        }
        return totalSqM / SQ_M_PER_SQ_KM;
    }

    throw new Error(`Unsupported geometry type for area calculation: ${geometry.type}`);
}

/**
 * Iterate over all [lon, lat] coordinate pairs in a Polygon, MultiPolygon,
 * Feature, or FeatureCollection.
 */
function collectCoordinates(geojson, out = []) {
    if (!geojson || typeof geojson !== 'object') {
        return out;
    }
    if (geojson.type === 'FeatureCollection' && Array.isArray(geojson.features)) {
        for (const feature of geojson.features) {
            collectCoordinates(feature, out);
        }
    } else if (geojson.type === 'Feature' && geojson.geometry) {
        collectCoordinates(geojson.geometry, out);
    } else if (geojson.type === 'Polygon' && Array.isArray(geojson.coordinates)) {
        for (const ring of geojson.coordinates) {
            if (Array.isArray(ring)) {
                for (const pt of ring) {
                    out.push(pt);
                }
            }
        }
    } else if (geojson.type === 'MultiPolygon' && Array.isArray(geojson.coordinates)) {
        for (const poly of geojson.coordinates) {
            if (Array.isArray(poly)) {
                for (const ring of poly) {
                    if (Array.isArray(ring)) {
                        for (const pt of ring) {
                            out.push(pt);
                        }
                    }
                }
            }
        }
    }
    return out;
}

/**
 * Validate that a GeoJSON dataset uses WGS84 (EPSG:4326) coordinates within
 * Goa's geographic bounds (lon 73.6–74.4, lat 14.8–15.9).
 *
 * @param {object} geojson - GeoJSON FeatureCollection, Feature, or Geometry
 * @param {object} [options]
 * @param {object} [options.bounds=GOA_BOUNDS] - Allowed lon/lat bounds
 * @returns {{ valid: boolean, crs: string, errors: string[], bbox: number[] | null }}
 */
export function validateCrs(geojson, options = {}) {
    const bounds = options.bounds || GOA_BOUNDS;
    const errors = [];

    if (!geojson || typeof geojson !== 'object') {
        return { valid: false, crs: 'unknown', errors: ['Input is not a valid GeoJSON object'], bbox: null };
    }

    // Check explicit CRS property if present (RFC 7946 deprecated CRS, but legacy exports include it)
    let declaredCrs = 'EPSG:4326';
    if (geojson.crs && typeof geojson.crs === 'object') {
        const crsName = String(geojson.crs.properties?.name || '').trim();
        if (crsName) {
            declaredCrs = crsName;
            const isWgs84 = /4326|CRS84|WGS84/i.test(crsName);
            if (!isWgs84) {
                errors.push(
                    `Unsupported CRS "${crsName}". Expected WGS84 geographic coordinates (EPSG:4326 / CRS84). Reproject before running analysis.`
                );
            }
        }
    }

    const coords = collectCoordinates(geojson);
    if (coords.length === 0) {
        errors.push('No polygon coordinates found to validate CRS and Goa bounds.');
        return { valid: false, crs: declaredCrs, errors, bbox: null };
    }

    let minLon = Infinity;
    let maxLon = -Infinity;
    let minLat = Infinity;
    let maxLat = -Infinity;
    let projectedHintCount = 0;
    let outOfGoaCount = 0;
    let nonFiniteCount = 0;

    for (const pt of coords) {
        if (!Array.isArray(pt) || pt.length < 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
            nonFiniteCount++;
            continue;
        }
        const [lon, lat] = pt;
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;

        if (Math.abs(lon) > 180 || Math.abs(lat) > 90) {
            projectedHintCount++;
        } else if (
            lon < bounds.minLon || lon > bounds.maxLon ||
            lat < bounds.minLat || lat > bounds.maxLat
        ) {
            outOfGoaCount++;
        }
    }

    if (nonFiniteCount > 0) {
        errors.push(`Found ${nonFiniteCount} coordinate(s) with non-finite or malformed values.`);
    }
    if (projectedHintCount > 0) {
        errors.push(
            `Detected ${projectedHintCount} projected/non-degree coordinate(s) (e.g. UTM meters outside [-180,180]/[-90,90]). Expected WGS84 EPSG:4326 lon/lat.`
        );
    }
    if (outOfGoaCount > 0) {
        errors.push(
            `Found ${outOfGoaCount} coordinate(s) outside Goa WGS84 bounds (lon ${bounds.minLon}–${bounds.maxLon}, lat ${bounds.minLat}–${bounds.maxLat}). Observed bbox: [${minLon.toFixed(4)}, ${minLat.toFixed(4)}, ${maxLon.toFixed(4)}, ${maxLat.toFixed(4)}].`
        );
    }

    const bbox = Number.isFinite(minLon) ? [minLon, minLat, maxLon, maxLat] : null;
    return {
        valid: errors.length === 0,
        crs: errors.length === 0 ? 'EPSG:4326' : declaredCrs,
        errors,
        bbox
    };
}

function isValidPosition(pt) {
    return Array.isArray(pt) && pt.length >= 2 && Number.isFinite(pt[0]) && Number.isFinite(pt[1]);
}

function positionsEqual(a, b) {
    return a[0] === b[0] && a[1] === b[1];
}

function normalizeRing(ring, ringLabel, repairs, errors) {
    if (!Array.isArray(ring) || ring.length === 0) {
        errors.push(`${ringLabel} is not a non-empty coordinate array.`);
        return null;
    }

    const cleaned = [];
    for (let i = 0; i < ring.length; i++) {
        if (!isValidPosition(ring[i])) {
            errors.push(`${ringLabel} has invalid/non-finite position at index ${i}.`);
            return null;
        }
        const pt = [Number(ring[i][0]), Number(ring[i][1])];
        // Drop consecutive duplicate vertices (except final closing check)
        if (cleaned.length === 0 || !positionsEqual(cleaned[cleaned.length - 1], pt)) {
            cleaned.push(pt);
        }
    }

    if (cleaned.length < 3) {
        errors.push(`${ringLabel} is degenerate (fewer than 3 distinct positions).`);
        return null;
    }

    if (!positionsEqual(cleaned[0], cleaned[cleaned.length - 1])) {
        cleaned.push([cleaned[0][0], cleaned[0][1]]);
        repairs.push(`Auto-closed unclosed ${ringLabel}.`);
    }

    if (cleaned.length < 4) {
        errors.push(`${ringLabel} is degenerate (fewer than 4 positions after closure).`);
        return null;
    }

    const planarArea2 = Math.abs(signedPlanarArea2(cleaned.slice(0, -1)));
    const area = computeRingAreaSqMeters(cleaned);
    if (planarArea2 <= 1e-14 || area <= 1e-2) {
        errors.push(`${ringLabel} is degenerate (zero area / collinear vertices).`);
        return null;
    }

    return cleaned;
}

/**
 * Validate and normalize a GeoJSON Polygon or MultiPolygon geometry.
 * Auto-closes unclosed rings and rejects degenerate or non-finite rings.
 *
 * @param {object} geometry
 * @returns {{ valid: boolean, geometry: object | null, repaired: boolean, repairs: string[], errors: string[] }}
 */
export function validateAndNormalizeGeometry(geometry) {
    const repairs = [];
    const errors = [];

    if (!geometry || typeof geometry !== 'object') {
        return { valid: false, geometry: null, repaired: false, repairs, errors: ['Missing or non-object geometry.'] };
    }

    if (geometry.type !== 'Polygon' && geometry.type !== 'MultiPolygon') {
        return {
            valid: false,
            geometry: null,
            repaired: false,
            repairs,
            errors: [`Unsupported geometry type "${geometry.type}". Expected Polygon or MultiPolygon.`]
        };
    }

    const normalizePolygonCoords = (polyCoords, polyLabel) => {
        if (!Array.isArray(polyCoords) || polyCoords.length === 0) {
            errors.push(`${polyLabel} has no rings.`);
            return null;
        }
        const normalizedRings = [];
        for (let r = 0; r < polyCoords.length; r++) {
            const label = r === 0 ? `${polyLabel} exterior ring` : `${polyLabel} hole ring ${r}`;
            const norm = normalizeRing(polyCoords[r], label, repairs, errors);
            if (!norm) {
                return null;
            }
            normalizedRings.push(norm);
        }
        return normalizedRings;
    };

    if (geometry.type === 'Polygon') {
        const coords = normalizePolygonCoords(geometry.coordinates, 'Polygon');
        if (!coords) {
            return { valid: false, geometry: null, repaired: repairs.length > 0, repairs, errors };
        }
        return {
            valid: true,
            geometry: { type: 'Polygon', coordinates: coords },
            repaired: repairs.length > 0,
            repairs,
            errors
        };
    }

    // MultiPolygon
    if (!Array.isArray(geometry.coordinates) || geometry.coordinates.length === 0) {
        return { valid: false, geometry: null, repaired: false, repairs, errors: ['MultiPolygon has no polygons.'] };
    }
    const normalizedPolys = [];
    for (let p = 0; p < geometry.coordinates.length; p++) {
        const poly = normalizePolygonCoords(geometry.coordinates[p], `MultiPolygon[${p}]`);
        if (!poly) {
            return { valid: false, geometry: null, repaired: repairs.length > 0, repairs, errors };
        }
        normalizedPolys.push(poly);
    }

    return {
        valid: true,
        geometry: { type: 'MultiPolygon', coordinates: normalizedPolys },
        repaired: repairs.length > 0,
        repairs,
        errors
    };
}

// ---------------------------------------------------------------------------
// Census 2011 Urban Schema Validation (rejects Village Panchayat datasets)
// ---------------------------------------------------------------------------

const PANCHAYAT_KEY_PATTERN = /(^|_)(vp|gram_panchayat|village_panchayat|panchayat)(_|$)/i;
const PANCHAYAT_VALUE_PATTERN = /\b(village\s*panchayat|gram\s*panchayat|panchayat)\b/i;

const CENSUS_CODE_KEYS = [
    'census_2011_code',
    'census_code_2011',
    'village_code_2011',
    'town_code_2011',
    'CENSUS_CODE_2011',
    'pc11_tv_id',
    'shrid'
];

/**
 * Validate that a boundary FeatureCollection represents Census 2011 urban
 * census-village / census-town units rather than Village Panchayats or rural areas.
 *
 * @param {object} boundaryCollection - GeoJSON FeatureCollection
 * @returns {{ valid: boolean, errors: string[], warnings: string[] }}
 */
export function validateUrbanBoundarySchema(boundaryCollection) {
    const errors = [];
    const warnings = [];

    if (!boundaryCollection || boundaryCollection.type !== 'FeatureCollection' || !Array.isArray(boundaryCollection.features)) {
        return {
            valid: false,
            errors: ['Boundary dataset must be a GeoJSON FeatureCollection with a features array.'],
            warnings
        };
    }

    if (boundaryCollection.features.length === 0) {
        return {
            valid: false,
            errors: ['Boundary FeatureCollection contains zero features.'],
            warnings
        };
    }

    // Check top-level metadata for mislabeled Village Panchayat datasets
    const topMetaText = [
        boundaryCollection.name,
        boundaryCollection.geography_type,
        boundaryCollection.admin_level,
        boundaryCollection.metadata?.geography_type,
        boundaryCollection.metadata?.admin_level,
        boundaryCollection.metadata?.source
    ]
        .filter(Boolean)
        .join(' ');

    if (PANCHAYAT_VALUE_PATTERN.test(topMetaText)) {
        errors.push(
            'Dataset appears to be a Village Panchayat boundary layer. Issue #198 requires Census 2011 urban census-village / census-town boundaries (14 Statutory Towns + 56 Census Towns), not Village Panchayats.'
        );
    }

    let censusFieldMatches = 0;
    let panchayatFeatureCount = 0;
    let ruralFeatureCount = 0;

    for (let i = 0; i < boundaryCollection.features.length; i++) {
        const props = boundaryCollection.features[i]?.properties || {};
        const keys = Object.keys(props);

        // Detect panchayat-specific keys or geography values
        const hasPanchayatKey = keys.some((k) => PANCHAYAT_KEY_PATTERN.test(k));
        const hasPanchayatValue = Object.entries(props).some(([k, v]) => {
            if (typeof v !== 'string') return false;
            if (/type|level|geography|category|source|admin/i.test(k)) {
                return PANCHAYAT_VALUE_PATTERN.test(v);
            }
            return false;
        });

        if (hasPanchayatKey || hasPanchayatValue) {
            panchayatFeatureCount++;
        }

        // Check for Census 2011 urban schema fields
        const hasCensusCode = CENSUS_CODE_KEYS.some(
            (k) => props[k] !== undefined && props[k] !== null && String(props[k]).trim() !== ''
        );
        const truVal = props.TRU ?? props.tru ?? props.urban_rural;
        const hasUrbanTru = typeof truVal === 'string' && /^(urban|u)$/i.test(truVal.trim());
        const isRuralTru = typeof truVal === 'string' && /^(rural|r)$/i.test(truVal.trim());
        const townTypeVal = props.town_type ?? props.TOWN_TYPE ?? props.urban_type;
        const hasTownType = typeof townTypeVal === 'string' && townTypeVal.trim().length > 0;

        if (isRuralTru) {
            ruralFeatureCount++;
        }
        if (hasCensusCode || hasUrbanTru || hasTownType) {
            censusFieldMatches++;
        }
    }

    if (panchayatFeatureCount > 0) {
        errors.push(
            `Detected ${panchayatFeatureCount} feature(s) with Village Panchayat schema attributes. Replace with Census 2011 urban census-village / census-town boundaries.`
        );
    }

    if (ruralFeatureCount > 0) {
        errors.push(
            `Detected ${ruralFeatureCount} feature(s) marked as Rural (TRU=Rural). Filter boundaries to Census 2011 urban units (TRU=Urban) before running analysis.`
        );
    }

    if (censusFieldMatches === 0) {
        errors.push(
            'Boundary features are missing Census 2011 urban schema fields (expected at least one of: census_2011_code / village_code_2011 / town_code_2011, TRU="Urban", or town_type).'
        );
    } else if (censusFieldMatches < boundaryCollection.features.length) {
        warnings.push(
            `${boundaryCollection.features.length - censusFieldMatches} of ${boundaryCollection.features.length} boundary features lack explicit Census 2011 urban metadata fields.`
        );
    }

    return {
        valid: errors.length === 0,
        errors,
        warnings
    };
}

// ---------------------------------------------------------------------------
// Exact Polygon Triangulation & Convex-Polygon Intersection (Pure JS)
// ---------------------------------------------------------------------------

function ringBBox(ring) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < ring.length; i++) {
        const x = ring[i][0], y = ring[i][1];
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
    }
    return [minX, minY, maxX, maxY];
}

function bboxesOverlap(a, b) {
    return a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
}

function signedPlanarArea2(pts) {
    let sum = 0;
    for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        const b = pts[(i + 1) % pts.length];
        sum += a[0] * b[1] - b[0] * a[1];
    }
    return sum;
}

function cross2D(a, b, c) {
    return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

function pointInTriangle(p, a, b, c) {
    const eps = 1e-12;
    const c1 = cross2D(a, b, p);
    const c2 = cross2D(b, c, p);
    const c3 = cross2D(c, a, p);
    return c1 >= -eps && c2 >= -eps && c3 >= -eps;
}

/**
 * Triangulate a simple closed ring into CCW triangles using ear-clipping.
 * Works for both convex and concave simple polygons.
 *
 * @param {Array<[number, number]>} closedRing
 * @returns {Array<[[number,number],[number,number],[number,number]]>}
 */
function triangulateRing(closedRing) {
    // Strip closing duplicate vertex
    const pts = closedRing.slice(0, -1).map((p) => [p[0], p[1]]);
    if (pts.length < 3) return [];

    // Ensure CCW winding in planar (lon, lat) space
    if (signedPlanarArea2(pts) < 0) {
        pts.reverse();
    }

    if (pts.length === 3) {
        return [[pts[0], pts[1], pts[2]]];
    }

    const indices = pts.map((_, idx) => idx);
    const triangles = [];
    let guard = indices.length * indices.length + 10;

    while (indices.length > 3 && guard-- > 0) {
        let earFound = false;
        const m = indices.length;

        for (let i = 0; i < m; i++) {
            const prevIdx = indices[(i - 1 + m) % m];
            const currIdx = indices[i];
            const nextIdx = indices[(i + 1) % m];

            const a = pts[prevIdx];
            const b = pts[currIdx];
            const c = pts[nextIdx];

            // Must be a convex vertex (CCW turn)
            if (cross2D(a, b, c) <= 1e-15) {
                continue;
            }

            // Ensure no other vertex lies inside triangle (a, b, c)
            let containsOther = false;
            for (let j = 0; j < m; j++) {
                const testIdx = indices[j];
                if (testIdx === prevIdx || testIdx === currIdx || testIdx === nextIdx) {
                    continue;
                }
                if (pointInTriangle(pts[testIdx], a, b, c)) {
                    containsOther = true;
                    break;
                }
            }

            if (!containsOther) {
                triangles.push([a, b, c]);
                indices.splice(i, 1);
                earFound = true;
                break;
            }
        }

        if (!earFound) {
            // Fallback for nearly collinear vertices: clip the sharpest convex vertex
            let bestI = 0;
            let bestCross = -Infinity;
            for (let i = 0; i < indices.length; i++) {
                const a = pts[indices[(i - 1 + indices.length) % indices.length]];
                const b = pts[indices[i]];
                const c = pts[indices[(i + 1) % indices.length]];
                const cr = cross2D(a, b, c);
                if (cr > bestCross) {
                    bestCross = cr;
                    bestI = i;
                }
            }
            const a = pts[indices[(bestI - 1 + indices.length) % indices.length]];
            const b = pts[indices[bestI]];
            const c = pts[indices[(bestI + 1) % indices.length]];
            if (Math.abs(bestCross) > 1e-15) {
                triangles.push([a, b, c]);
            }
            indices.splice(bestI, 1);
        }
    }

    if (indices.length === 3) {
        const a = pts[indices[0]];
        const b = pts[indices[1]];
        const c = pts[indices[2]];
        if (Math.abs(cross2D(a, b, c)) > 1e-15) {
            triangles.push([a, b, c]);
        }
    }

    return triangles;
}

/**
 * Sutherland-Hodgman clipping of a convex subject polygon by a CCW convex clip polygon.
 *
 * @param {Array<[number, number]>} subject - Open array of [x, y] vertices
 * @param {Array<[number, number]>} clip - Open CCW array of [x, y] vertices
 * @returns {Array<[number, number]>} Clipped open convex polygon vertices (or empty)
 */
function clipConvexPolygon(subject, clip) {
    let output = subject;
    const clipLen = clip.length;

    for (let i = 0; i < clipLen; i++) {
        if (output.length === 0) return [];
        const cp1 = clip[i];
        const cp2 = clip[(i + 1) % clipLen];
        const input = output;
        output = [];

        let s = input[input.length - 1];
        for (let j = 0; j < input.length; j++) {
            const e = input[j];
            const eInside = cross2D(cp1, cp2, e) >= -1e-12;
            const sInside = cross2D(cp1, cp2, s) >= -1e-12;

            if (eInside) {
                if (!sInside) {
                    const inter = segmentLineIntersection(s, e, cp1, cp2);
                    if (inter) output.push(inter);
                }
                output.push(e);
            } else if (sInside) {
                const inter = segmentLineIntersection(s, e, cp1, cp2);
                if (inter) output.push(inter);
            }
            s = e;
        }
    }

    return output;
}

function segmentLineIntersection(a, b, c, d) {
    const dx1 = b[0] - a[0];
    const dy1 = b[1] - a[1];
    const dx2 = d[0] - c[0];
    const dy2 = d[1] - c[1];
    const denom = dx1 * dy2 - dy1 * dx2;
    if (Math.abs(denom) < 1e-18) {
        return null;
    }
    const t = ((c[0] - a[0]) * dy2 - (c[1] - a[1]) * dx2) / denom;
    return [a[0] + t * dx1, a[1] + t * dy1];
}

function convexPolygonAreaSqKm(openPts) {
    if (openPts.length < 3) return 0;
    const closed = [...openPts, openPts[0]];
    return computeRingAreaSqMeters(closed) / SQ_M_PER_SQ_KM;
}

/**
 * Prepare a normalized Polygon or MultiPolygon into triangulated outer/hole
 * components with bounding boxes for fast exact intersection calculations.
 */
function prepareGeometry(geometry) {
    const polys = geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates;
    const components = [];
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;

    for (const rings of polys) {
        const outerRing = rings[0];
        const outerBox = ringBBox(outerRing);
        if (outerBox[0] < minX) minX = outerBox[0];
        if (outerBox[1] < minY) minY = outerBox[1];
        if (outerBox[2] > maxX) maxX = outerBox[2];
        if (outerBox[3] > maxY) maxY = outerBox[3];

        const outerTris = triangulateRing(outerRing).map((tri) => ({
            tri,
            bbox: ringBBox(tri)
        }));

        const holes = [];
        for (let h = 1; h < rings.length; h++) {
            const holeRing = rings[h];
            holes.push({
                bbox: ringBBox(holeRing),
                tris: triangulateRing(holeRing).map((tri) => ({
                    tri,
                    bbox: ringBBox(tri)
                }))
            });
        }

        components.push({
            bbox: outerBox,
            outerTris,
            holes
        });
    }

    return {
        bbox: [minX, minY, maxX, maxY],
        components
    };
}

function intersectTriSetsAreaSqKm(trisA, trisB) {
    let total = 0;
    for (let i = 0; i < trisA.length; i++) {
        const ta = trisA[i];
        for (let j = 0; j < trisB.length; j++) {
            const tb = trisB[j];
            if (!bboxesOverlap(ta.bbox, tb.bbox)) continue;
            const clipped = clipConvexPolygon(ta.tri, tb.tri);
            if (clipped.length >= 3) {
                total += convexPolygonAreaSqKm(clipped);
            }
        }
    }
    return total;
}

function intersectTriSetsConvexPolys(trisA, trisB) {
    const polys = [];
    for (let i = 0; i < trisA.length; i++) {
        const ta = trisA[i];
        for (let j = 0; j < trisB.length; j++) {
            const tb = trisB[j];
            if (!bboxesOverlap(ta.bbox, tb.bbox)) continue;
            const clipped = clipConvexPolygon(ta.tri, tb.tri);
            if (clipped.length >= 3) {
                polys.push({
                    pts: clipped,
                    bbox: ringBBox(clipped)
                });
            }
        }
    }
    return polys;
}

/**
 * Compute exact intersection area in sq km between two prepared geometries,
 * accounting for interior holes via inclusion-exclusion.
 */
function computeIntersectionAreaSqKm(prepA, prepB) {
    if (!bboxesOverlap(prepA.bbox, prepB.bbox)) {
        return 0;
    }

    let total = 0;
    for (const compA of prepA.components) {
        for (const compB of prepB.components) {
            if (!bboxesOverlap(compA.bbox, compB.bbox)) continue;

            let area = intersectTriSetsAreaSqKm(compA.outerTris, compB.outerTris);
            if (area <= 0) continue;

            // Subtract (holes of A ∩ outer of B)
            for (const holeA of compA.holes) {
                if (!bboxesOverlap(holeA.bbox, compB.bbox)) continue;
                area -= intersectTriSetsAreaSqKm(holeA.tris, compB.outerTris);
            }

            // Subtract (outer of A ∩ holes of B)
            for (const holeB of compB.holes) {
                if (!bboxesOverlap(compA.bbox, holeB.bbox)) continue;
                area -= intersectTriSetsAreaSqKm(compA.outerTris, holeB.tris);
            }

            // Add back (holes of A ∩ holes of B)
            for (const holeA of compA.holes) {
                for (const holeB of compB.holes) {
                    if (!bboxesOverlap(holeA.bbox, holeB.bbox)) continue;
                    area += intersectTriSetsAreaSqKm(holeA.tris, holeB.tris);
                }
            }

            total += Math.max(0, area);
        }
    }

    return total;
}

/**
 * Compute exact triple intersection area (A ∩ B ∩ C) in sq km for
 * deduplicating overlapping urban units over an LULC polygon.
 */
function computeTripleIntersectionAreaSqKm(prepA, prepB, prepC) {
    if (
        !bboxesOverlap(prepA.bbox, prepB.bbox) ||
        !bboxesOverlap(prepA.bbox, prepC.bbox) ||
        !bboxesOverlap(prepB.bbox, prepC.bbox)
    ) {
        return 0;
    }

    // Represent (A ∩ B) as signed convex pieces (positive for outer∩outer, negative for hole intersections)
    let total = 0;
    for (const compA of prepA.components) {
        for (const compB of prepB.components) {
            if (!bboxesOverlap(compA.bbox, compB.bbox)) continue;
            if (!bboxesOverlap(compA.bbox, prepC.bbox) || !bboxesOverlap(compB.bbox, prepC.bbox)) continue;

            const signedPieces = [];
            for (const p of intersectTriSetsConvexPolys(compA.outerTris, compB.outerTris)) {
                signedPieces.push({ sign: 1, ...p });
            }
            for (const holeA of compA.holes) {
                if (!bboxesOverlap(holeA.bbox, compB.bbox)) continue;
                for (const p of intersectTriSetsConvexPolys(holeA.tris, compB.outerTris)) {
                    signedPieces.push({ sign: -1, ...p });
                }
            }
            for (const holeB of compB.holes) {
                if (!bboxesOverlap(compA.bbox, holeB.bbox)) continue;
                for (const p of intersectTriSetsConvexPolys(compA.outerTris, holeB.tris)) {
                    signedPieces.push({ sign: -1, ...p });
                }
            }
            for (const holeA of compA.holes) {
                for (const holeB of compB.holes) {
                    if (!bboxesOverlap(holeA.bbox, holeB.bbox)) continue;
                    for (const p of intersectTriSetsConvexPolys(holeA.tris, holeB.tris)) {
                        signedPieces.push({ sign: 1, ...p });
                    }
                }
            }

            for (const compC of prepC.components) {
                if (!bboxesOverlap(compA.bbox, compC.bbox) || !bboxesOverlap(compB.bbox, compC.bbox)) continue;
                for (const piece of signedPieces) {
                    if (!bboxesOverlap(piece.bbox, compC.bbox)) continue;
                    let pieceArea = 0;
                    for (const tc of compC.outerTris) {
                        if (!bboxesOverlap(piece.bbox, tc.bbox)) continue;
                        const clipped = clipConvexPolygon(piece.pts, tc.tri);
                        if (clipped.length >= 3) {
                            pieceArea += convexPolygonAreaSqKm(clipped);
                        }
                    }
                    for (const holeC of compC.holes) {
                        if (!bboxesOverlap(piece.bbox, holeC.bbox)) continue;
                        for (const th of holeC.tris) {
                            if (!bboxesOverlap(piece.bbox, th.bbox)) continue;
                            const clipped = clipConvexPolygon(piece.pts, th.tri);
                            if (clipped.length >= 3) {
                                pieceArea -= convexPolygonAreaSqKm(clipped);
                            }
                        }
                    }
                    total += piece.sign * Math.max(0, pieceArea);
                }
            }
        }
    }

    return Math.max(0, total);
}

// ---------------------------------------------------------------------------
// LULC Class Resolution & Analysis Orchestration
// ---------------------------------------------------------------------------

function extractLulcClassCode(properties) {
    if (!properties || typeof properties !== 'object') {
        return null;
    }
    const candidates = [
        properties.lulc_class,
        properties.worldcover_class,
        properties.class_code,
        properties.class,
        properties.DN,
        properties.value
    ];
    for (const val of candidates) {
        if (val === undefined) continue;
        if (val === null || val === '') return null;
        const num = Number(val);
        if (Number.isFinite(num)) {
            return num;
        }
        return NaN;
    }
    return null;
}

function extractUnitMetadata(properties, index) {
    const props = properties || {};
    const id = String(
        props.census_2011_code ??
        props.census_code_2011 ??
        props.village_code_2011 ??
        props.town_code_2011 ??
        props.CENSUS_CODE_2011 ??
        props.pc11_tv_id ??
        props.shrid ??
        props.id ??
        `unit_${index + 1}`
    );
    const name = String(
        props.name ??
        props.town_name ??
        props.village_name_2011 ??
        props.NAME ??
        id
    ).trim();
    const townType = String(props.town_type ?? props.TOWN_TYPE ?? props.urban_type ?? 'Urban').trim();
    const district = String(props.district ?? props.DISTRICT ?? props.district_name ?? 'Goa').trim();
    const tru = String(props.TRU ?? props.tru ?? 'Urban').trim();
    return { id, name, town_type: townType, district, tru };
}

function round6(n) {
    return Math.round(n * 1e6) / 1e6;
}

function round4(n) {
    return Math.round(n * 1e4) / 1e4;
}

function createEmptyClassMap() {
    const map = {};
    for (const code of WORLDCOVER_CLASS_CODES) {
        map[code] = 0;
    }
    return map;
}

function formatClassBreakdown(classAreas, classifiedSqKm) {
    const breakdown = {};
    for (const code of WORLDCOVER_CLASS_CODES) {
        const meta = WORLDCOVER_CLASSES[code];
        const area = round6(classAreas[code] || 0);
        const pct = classifiedSqKm > 0 ? round4((classAreas[code] / classifiedSqKm) * 100) : 0;
        breakdown[code] = {
            code,
            name: meta.name,
            slug: meta.slug,
            area_sq_km: area,
            pct_of_classified: pct
        };
    }
    return breakdown;
}

/**
 * Overlay Census 2011 Goa urban polygons against LULC class polygons/grid cells
 * and compute per-unit and Goa-wide deduplicated area (sq km) and percentage
 * distributions by ESA WorldCover class.
 *
 * @param {object} boundariesGeoJson - GeoJSON FeatureCollection of Census 2011 urban units
 * @param {object} lulcGeoJson - GeoJSON FeatureCollection of LULC polygons or grid cells
 * @param {object} [options]
 * @param {object} [options.bounds=GOA_BOUNDS] - Allowed WGS84 bounds
 * @param {boolean} [options.strictSchema=true] - Reject Village Panchayat / non-Census-2011 schemas
 * @returns {object} Structured analysis result
 */
export function analyzeUrbanLulc(boundariesGeoJson, lulcGeoJson, options = {}) {
    const bounds = options.bounds || GOA_BOUNDS;
    const strictSchema = options.strictSchema !== false;
    const warnings = [];

    // 1. Validate urban boundary schema (rejects Village Panchayats)
    const schemaCheck = validateUrbanBoundarySchema(boundariesGeoJson);
    if (strictSchema && !schemaCheck.valid) {
        throw new Error(`Invalid urban boundary schema: ${schemaCheck.errors.join(' ')}`);
    }
    warnings.push(...schemaCheck.warnings);

    if (!lulcGeoJson || lulcGeoJson.type !== 'FeatureCollection' || !Array.isArray(lulcGeoJson.features)) {
        throw new Error('LULC dataset must be a GeoJSON FeatureCollection with a features array.');
    }

    // 2. Validate CRS & Goa bounds on both datasets
    const boundaryCrs = validateCrs(boundariesGeoJson, { bounds });
    if (!boundaryCrs.valid) {
        throw new Error(`Boundary CRS/bounds validation failed: ${boundaryCrs.errors.join(' ')}`);
    }

    const lulcCrs = validateCrs(lulcGeoJson, { bounds });
    if (!lulcCrs.valid) {
        throw new Error(`LULC CRS/bounds validation failed: ${lulcCrs.errors.join(' ')}`);
    }

    // 3. Validate & normalize geometries, tracking repaired and skipped features
    const validation = {
        boundaries: { total: boundariesGeoJson.features.length, valid: 0, repaired: 0, skipped: 0, repairs: [], skipped_details: [] },
        lulc: { total: lulcGeoJson.features.length, valid: 0, repaired: 0, skipped: 0, repairs: [], skipped_details: [] }
    };

    const units = [];
    for (let i = 0; i < boundariesGeoJson.features.length; i++) {
        const feat = boundariesGeoJson.features[i];
        const meta = extractUnitMetadata(feat?.properties, i);
        const norm = validateAndNormalizeGeometry(feat?.geometry);
        if (!norm.valid) {
            validation.boundaries.skipped++;
            validation.boundaries.skipped_details.push({ index: i, id: meta.id, errors: norm.errors });
            warnings.push(`Skipped invalid boundary feature ${meta.id}: ${norm.errors.join('; ')}`);
            continue;
        }
        validation.boundaries.valid++;
        if (norm.repaired) {
            validation.boundaries.repaired++;
            validation.boundaries.repairs.push({ index: i, id: meta.id, repairs: norm.repairs });
            warnings.push(`Repaired boundary geometry for ${meta.id}: ${norm.repairs.join('; ')}`);
        }

        const totalAreaSqKm = computePolygonAreaSqKm(norm.geometry);
        units.push({
            ...meta,
            geometry: norm.geometry,
            prepared: prepareGeometry(norm.geometry),
            total_area_sq_km: totalAreaSqKm,
            classAreas: createEmptyClassMap(),
            explicitNodataSqKm: 0,
            overlapSqKm: 0,
            overlappingWith: []
        });
    }

    const lulcFeatures = [];
    const unknownCodesSet = new Set();

    for (let i = 0; i < lulcGeoJson.features.length; i++) {
        const feat = lulcGeoJson.features[i];
        const norm = validateAndNormalizeGeometry(feat?.geometry);
        if (!norm.valid) {
            validation.lulc.skipped++;
            validation.lulc.skipped_details.push({ index: i, errors: norm.errors });
            warnings.push(`Skipped invalid LULC feature #${i}: ${norm.errors.join('; ')}`);
            continue;
        }
        validation.lulc.valid++;
        if (norm.repaired) {
            validation.lulc.repaired++;
            validation.lulc.repairs.push({ index: i, repairs: norm.repairs });
        }

        const rawCode = extractLulcClassCode(feat?.properties);
        const isKnownClass = rawCode !== null && Number.isFinite(rawCode) && Boolean(WORLDCOVER_CLASSES[rawCode]);
        if (!isKnownClass && rawCode !== null && rawCode !== 0 && Number.isFinite(rawCode)) {
            unknownCodesSet.add(rawCode);
        }

        lulcFeatures.push({
            index: i,
            rawCode,
            isKnownClass,
            prepared: prepareGeometry(norm.geometry)
        });
    }

    if (unknownCodesSet.size > 0) {
        warnings.push(
            `Encountered unrecognized LULC class code(s) treated as nodata: ${[...unknownCodesSet].sort((a, b) => a - b).join(', ')}.`
        );
    }

    // 4. Detect overlapping urban boundary polygons
    const overlappingPairs = [];
    let totalPairwiseOverlapSqKm = 0;
    const overlapEpsilon = 1e-7;

    for (let i = 0; i < units.length; i++) {
        for (let j = i + 1; j < units.length; j++) {
            const ovArea = computeIntersectionAreaSqKm(units[i].prepared, units[j].prepared);
            if (ovArea > overlapEpsilon) {
                totalPairwiseOverlapSqKm += ovArea;
                units[i].overlapSqKm += ovArea;
                units[j].overlapSqKm += ovArea;
                units[i].overlappingWith.push(units[j].id);
                units[j].overlappingWith.push(units[i].id);
                overlappingPairs.push({
                    unit_a: units[i].id,
                    unit_b: units[j].id,
                    overlap_sq_km: round6(ovArea)
                });
            }
        }
    }

    if (overlappingPairs.length > 0) {
        warnings.push(
            `Detected ${overlappingPairs.length} overlapping urban boundary pair(s) totaling ${round6(totalPairwiseOverlapSqKm)} sq km. Goa-wide LULC totals are deduplicated across overlaps.`
        );
    }

    // 5. Spatial overlay: per-unit + deduplicated Goa-wide LULC accounting
    const goaClassAreas = createEmptyClassMap();
    let goaExplicitNodataSqKm = 0;

    for (const lulc of lulcFeatures) {
        const hitUnits = [];
        for (let u = 0; u < units.length; u++) {
            const area = computeIntersectionAreaSqKm(units[u].prepared, lulc.prepared);
            if (area > 0) {
                hitUnits.push({ unitIndex: u, area });
                if (lulc.isKnownClass) {
                    units[u].classAreas[lulc.rawCode] += area;
                } else {
                    units[u].explicitNodataSqKm += area;
                }
            }
        }

        if (hitUnits.length === 0) continue;

        // Deduplicated Goa-wide contribution of this LULC feature across urban units
        let dedupArea = hitUnits.reduce((acc, h) => acc + h.area, 0);
        if (hitUnits.length > 1) {
            for (let a = 0; a < hitUnits.length; a++) {
                for (let b = a + 1; b < hitUnits.length; b++) {
                    const uA = units[hitUnits[a].unitIndex];
                    const uB = units[hitUnits[b].unitIndex];
                    const triple = computeTripleIntersectionAreaSqKm(uA.prepared, uB.prepared, lulc.prepared);
                    dedupArea -= triple;
                }
            }
            dedupArea = Math.max(0, dedupArea);
        }

        if (lulc.isKnownClass) {
            goaClassAreas[lulc.rawCode] += dedupArea;
        } else {
            goaExplicitNodataSqKm += dedupArea;
        }
    }

    // 6. Finalize per-unit and Goa-wide summaries
    const unitResults = units.map((u) => {
        const classifiedSqKm = WORLDCOVER_CLASS_CODES.reduce((s, c) => s + u.classAreas[c], 0);
        const coveredSqKm = classifiedSqKm + u.explicitNodataSqKm;
        const uncoveredSqKm = Math.max(0, u.total_area_sq_km - coveredSqKm);
        const totalNodataSqKm = u.explicitNodataSqKm + uncoveredSqKm;

        return {
            id: u.id,
            name: u.name,
            town_type: u.town_type,
            district: u.district,
            tru: u.tru,
            total_area_sq_km: round6(u.total_area_sq_km),
            classified_area_sq_km: round6(classifiedSqKm),
            explicit_nodata_sq_km: round6(u.explicitNodataSqKm),
            uncovered_area_sq_km: round6(uncoveredSqKm),
            nodata_area_sq_km: round6(totalNodataSqKm),
            nodata_pct_of_unit: u.total_area_sq_km > 0 ? round4((totalNodataSqKm / u.total_area_sq_km) * 100) : 0,
            has_overlap: u.overlapSqKm > overlapEpsilon,
            overlap_sq_km: round6(u.overlapSqKm),
            overlapping_with: u.overlappingWith,
            classes: formatClassBreakdown(u.classAreas, classifiedSqKm)
        };
    });

    const rawSumUnitAreaSqKm = units.reduce((s, u) => s + u.total_area_sq_km, 0);
    const dedupUrbanAreaSqKm = Math.max(0, rawSumUnitAreaSqKm - totalPairwiseOverlapSqKm);
    const goaClassifiedSqKm = WORLDCOVER_CLASS_CODES.reduce((s, c) => s + goaClassAreas[c], 0);
    const goaUncoveredSqKm = Math.max(0, dedupUrbanAreaSqKm - (goaClassifiedSqKm + goaExplicitNodataSqKm));
    const goaTotalNodataSqKm = goaExplicitNodataSqKm + goaUncoveredSqKm;

    const isSynthetic = Boolean(
        boundariesGeoJson.synthetic ||
        boundariesGeoJson.metadata?.synthetic ||
        lulcGeoJson.synthetic ||
        lulcGeoJson.metadata?.synthetic
    );

    return {
        metadata: {
            crs: 'EPSG:4326',
            area_method: 'WGS84 authalic ellipsoidal equal-area (Chamberlain-Duquette)',
            lulc_taxonomy: 'ESA WorldCover 10m 2021 v200 (CC-BY-4.0)',
            synthetic: isSynthetic,
            attribution: [
                'ESA WorldCover 10m 2021 v200 (CC-BY-4.0) — © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021)',
                'Census of India 2011 Urban Units (Statutory Towns & Census Towns)'
            ]
        },
        validation,
        overlaps: {
            overlapping_pair_count: overlappingPairs.length,
            total_pairwise_overlap_sq_km: round6(totalPairwiseOverlapSqKm),
            pairs: overlappingPairs
        },
        goa_urban_summary: {
            unit_count: unitResults.length,
            raw_sum_unit_area_sq_km: round6(rawSumUnitAreaSqKm),
            deduplicated_urban_area_sq_km: round6(dedupUrbanAreaSqKm),
            classified_area_sq_km: round6(goaClassifiedSqKm),
            explicit_nodata_sq_km: round6(goaExplicitNodataSqKm),
            uncovered_area_sq_km: round6(goaUncoveredSqKm),
            nodata_area_sq_km: round6(goaTotalNodataSqKm),
            nodata_pct_of_urban: dedupUrbanAreaSqKm > 0 ? round4((goaTotalNodataSqKm / dedupUrbanAreaSqKm) * 100) : 0,
            unknown_class_codes: [...unknownCodesSet].sort((a, b) => a - b),
            classes: formatClassBreakdown(goaClassAreas, goaClassifiedSqKm)
        },
        units: unitResults,
        warnings
    };
}

/**
 * Serialize an analysis result to RFC 4180 CSV with one row per urban unit
 * plus a final GOA_URBAN_TOTAL summary row.
 *
 * @param {object} result - Output of analyzeUrbanLulc
 * @returns {string} CSV text
 */
export function formatSummaryCsv(result) {
    const escapeCsv = (val) => {
        const str = val === null || val === undefined ? '' : String(val);
        if (/[",\r\n]/.test(str)) {
            return `"${str.replace(/"/g, '""')}"`;
        }
        return str;
    };

    const classHeaders = [];
    for (const code of WORLDCOVER_CLASS_CODES) {
        const slug = WORLDCOVER_CLASSES[code].slug;
        classHeaders.push(`wc_${code}_${slug}_sq_km`, `wc_${code}_${slug}_pct`);
    }

    const headers = [
        'unit_id',
        'unit_name',
        'town_type',
        'district',
        'tru',
        'total_area_sq_km',
        'classified_area_sq_km',
        'nodata_area_sq_km',
        'nodata_pct',
        'overlap_sq_km',
        ...classHeaders
    ];

    const rows = [headers.map(escapeCsv).join(',')];

    for (const u of result.units) {
        const classCols = [];
        for (const code of WORLDCOVER_CLASS_CODES) {
            const c = u.classes[code];
            classCols.push(c.area_sq_km, c.pct_of_classified);
        }
        rows.push(
            [
                u.id,
                u.name,
                u.town_type,
                u.district,
                u.tru,
                u.total_area_sq_km,
                u.classified_area_sq_km,
                u.nodata_area_sq_km,
                u.nodata_pct_of_unit,
                u.overlap_sq_km,
                ...classCols
            ].map(escapeCsv).join(',')
        );
    }

    const s = result.goa_urban_summary;
    const totalClassCols = [];
    for (const code of WORLDCOVER_CLASS_CODES) {
        const c = s.classes[code];
        totalClassCols.push(c.area_sq_km, c.pct_of_classified);
    }
    rows.push(
        [
            'GOA_URBAN_TOTAL',
            result.metadata.synthetic ? 'Goa Urban Total (SYNTHETIC)' : 'Goa Urban Total (Deduplicated)',
            'All Urban',
            'Goa',
            'Urban',
            s.deduplicated_urban_area_sq_km,
            s.classified_area_sq_km,
            s.nodata_area_sq_km,
            s.nodata_pct_of_urban,
            result.overlaps.total_pairwise_overlap_sq_km,
            ...totalClassCols
        ].map(escapeCsv).join(',')
    );

    return `${rows.join('\n')}\n`;
}
