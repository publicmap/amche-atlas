/**
 * OSM element groups - resolves the `osm(...)` layer shorthand, which names
 * one element (`osm(w1362344417)`) or several as a single layer
 * (`osm(w1362344417,r21057460,n123)`), into a `geojson` layer config.
 *
 * One element goes through OSMApi.createConfigFromRef (the OSM API). A group,
 * and every `osm(...)` entry on the map when there are several, is fetched in
 * one Overpass request (OSMApi.fetchElementsGeoJSON) - Overpass rate-limits
 * back-to-back requests, and the OSM API has no batch call that also returns
 * geometry.
 */

import { OSMApi } from './osm-url-api.js';

export function refsFromId(id) {
    const refs = OSMApi.parseRefList(String(id ?? '')) || OSMApi.parseShorthand(String(id ?? ''));
    if (refs?.length) return refs;
    const single = OSMApi.extractRef(id);
    return single ? [single] : null;
}

function primaryProps(refs, features) {
    return refs.map(({ type, id }) => features.find(f => f.id === `${type}/${id}`)?.properties || {});
}

function groupTitle(refs, features) {
    const names = primaryProps(refs, features).map(p => p.name).filter(Boolean);
    if (names.length === 0) return `OSM ${OSMApi.compactList(refs).replace(/,/g, ', ')}`;
    if (names.length <= 3) return names.join(', ');
    return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}

export function createGroupConfig(refs, geojson) {
    const title = groupTitle(refs, geojson.features);
    const links = refs.map(({ type, id }) =>
        `<a href='${OSMApi.osmUrlToObject(type, id)}' target='_blank'>${OSMApi.compactRef(type, id)}</a>`).join(', ');
    const config = {
        title,
        type: 'geojson',
        id: OSMApi.layerIdFor(refs),
        geojson,
        description: `${refs.length} features (${links}) exported from OpenStreetMap via <a href='${OSMApi.overpassBatchTurboUrl(refs)}' target='_blank'>Overpass API</a>.`,
        attribution: `© <a href='https://www.openstreetmap.org/copyright' target='_blank'>OpenStreetMap contributors</a>`,
        bbox: OSMApi.bboxFromGeoJSON(geojson),
        style: OSMApi.styleForGeometryTypes(geojson),
        inspect: { id: 'id', title: 'name', label: 'name' },
        initiallyChecked: false
    };
    if (config.bbox === undefined) delete config.bbox;
    return config;
}

// Overpass's public instance often answers 502/504 under load; the OSM API
// serves the same elements one request each.
async function fetchEachFromOsmApi(refs) {
    const settled = await Promise.allSettled(refs.map(({ type, id }) => OSMApi.fetchElementGeoJSON(type, id)));
    const byRef = new Map();
    settled.forEach((result, i) => {
        if (result.status === 'fulfilled') byRef.set(`${refs[i].type}/${refs[i].id}`, result.value.features);
    });
    return byRef;
}

async function configForGroup(refs, byRef) {
    const missing = [];
    const features = refs.flatMap(({ type, id }) => {
        const found = byRef.get(`${type}/${id}`) || [];
        if (found.length === 0) missing.push(`${type} ${id}`);
        return found;
    });
    if (features.length === 0) {
        throw new Error(`OSM ${missing.join(', ')} not found or has no geometry`);
    }
    if (missing.length) console.warn(`[OSM] Not found or no geometry, left out: ${missing.join(', ')}`);

    const geojson = { type: 'FeatureCollection', features };
    if (refs.length === 1) return OSMApi.createConfig(refs[0].type, refs[0].id, geojson, 'overpass');
    return createGroupConfig(refs, geojson);
}

/**
 * Resolves several `osm(...)` entries with one Overpass request. `groups` is a
 * list of ref lists (one per entry); the result holds a config or an Error per
 * group, in order, so one unresolvable entry doesn't drop the rest.
 */
export async function createConfigsForGroups(groups) {
    const all = [];
    groups.flat().forEach(ref => {
        if (!all.some(r => r.type === ref.type && r.id === ref.id)) all.push(ref);
    });
    const byRef = await OSMApi.fetchElementsGeoJSON(all).catch(error => {
        console.warn('[OSM] Overpass request failed, fetching each element from the OSM API:', error);
        return fetchEachFromOsmApi(all);
    });
    return Promise.all(groups.map(refs => configForGroup(refs, byRef).catch(error => error)));
}

/** Resolves an `osm` shorthand id - `w1`, `way/1` or `w1,r2` - into a layer config. */
export async function createConfigFromId(id) {
    const refs = refsFromId(id);
    if (!refs) {
        throw new Error('Could not parse an OSM element reference (expected e.g. "osm(r12345)", "osm(w12345)", or "osm(w1,r2,n3)")');
    }
    if (refs.length === 1) return OSMApi.createConfigFromRef(refs[0]);
    const [result] = await createConfigsForGroups([refs]);
    if (result instanceof Error) throw result;
    return result;
}
