/**
 * Switching to an atlas whose area lies outside the map's view takes the map
 * there: to the atlas's own `map` view when it has one, otherwise to its
 * extent. An atlas that overlaps the view leaves the camera where it is.
 */
export function atlasOutsideView(map, bbox) {
    if (!map || !Array.isArray(bbox) || bbox.length !== 4 || !bbox.every(Number.isFinite)) return false;
    const view = map.getBounds();
    return bbox[0] > view.getEast() || bbox[2] < view.getWest() || bbox[1] > view.getNorth() || bbox[3] < view.getSouth();
}

/**
 * `resetOrientation` (the index atlas) also puts the rotation and pitch back to
 * the atlas's own `map.bearing` / `map.pitch`, 0 when it sets none, whether or not
 * the map has to move.
 */
export function moveToAtlasIfOutside(map, meta, { resetOrientation = false } = {}) {
    if (!map || !meta) return false;
    const view = meta.map;
    const orientation = resetOrientation ? { bearing: view?.bearing ?? 0, pitch: view?.pitch ?? 0 } : null;
    if (!atlasOutsideView(map, meta.bbox)) {
        if (orientation) map.easeTo({ ...orientation, essential: true });
        return false;
    }
    const keep = { bearing: view?.bearing ?? map.getBearing(), pitch: view?.pitch ?? map.getPitch() };
    if (Array.isArray(view?.center) && Number.isFinite(view.zoom)) {
        map.flyTo({ center: view.center, zoom: view.zoom, ...keep, ...orientation, essential: true });
    } else {
        map.fitBounds([[meta.bbox[0], meta.bbox[1]], [meta.bbox[2], meta.bbox[3]]], { padding: 40, ...orientation, essential: true });
    }
    return true;
}
