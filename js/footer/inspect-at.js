const SETTLE_MS = 1500;

/** Flies to a point and inspects it there, as a click on the map would once it has settled. */
export function inspectAt([lng, lat], zoom) {
    const map = window.map;
    if (!map) return;
    const click = () => map.fire('click', { lngLat: { lng, lat }, point: map.project([lng, lat]), originalEvent: new MouseEvent('click') });
    map.once('moveend', () => {
        const timer = setTimeout(() => { map.off('idle', settled); click(); }, SETTLE_MS);
        const settled = () => { clearTimeout(timer); click(); };
        map.once('idle', settled);
    });
    map.flyTo({ center: [lng, lat], zoom: Math.max(map.getZoom(), zoom), essential: true });
}
