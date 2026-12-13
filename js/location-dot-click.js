/**
 * Makes the location dot (js/geolocation-watch.js) a button: a click on it
 * brings the map's center to it, and a click on it once it is already in the
 * center zooms in on it. The click goes no further, so it neither drops a
 * marker nor inspects the features under the dot.
 */
const CENTERED_PX = 8;
const ZOOM_TO = 17;
const ZOOM_STEP = 2;

const DOT = '.mapboxgl-user-location-dot, .maplibregl-user-location-dot';

function dotMarker(map, target) {
    const element = target.closest?.(DOT);
    if (!element) return null;
    return (map._markers || []).find((marker) => marker.getElement() === element || marker.getElement().contains(element)) || null;
}

export function installLocationDotClick(map) {
    const container = map.getContainer();
    const stop = (e) => {
        if (e.target.closest?.(DOT)) e.stopPropagation();
    };
    const click = (e) => {
        const marker = dotMarker(map, e.target);
        if (!marker) return;
        e.stopPropagation();
        e.preventDefault();
        const lngLat = marker.getLngLat();
        const point = map.project(lngLat);
        const middle = map.project(map.getCenter());
        const centered = Math.hypot(point.x - middle.x, point.y - middle.y) <= CENTERED_PX;
        if (!centered) {
            map.easeTo({ center: lngLat });
            return;
        }
        const zoom = map.getZoom();
        const next = zoom < ZOOM_TO - 0.5 ? ZOOM_TO : zoom + ZOOM_STEP;
        map.flyTo({ center: lngLat, zoom: Math.min(next, map.getMaxZoom()) });
    };
    ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick'].forEach((type) => container.addEventListener(type, stop, true));
    container.addEventListener('click', click, true);
    const observer = new MutationObserver(() => {
        container.querySelectorAll(DOT).forEach((dot) => {
            if (dot.title) return;
            dot.title = 'Center the map on your location; click again to zoom in';
            dot.setAttribute('role', 'button');
        });
    });
    observer.observe(map.getCanvasContainer(), { childList: true });
    return () => {
        observer.disconnect();
        ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'touchstart', 'touchend', 'dblclick'].forEach((type) => container.removeEventListener(type, stop, true));
        container.removeEventListener('click', click, true);
    };
}
