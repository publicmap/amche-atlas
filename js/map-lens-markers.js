/**
 * LensOverlays - the main map's markers and popups (location pins,
 * clicked-point balloons, hover and attribute popups, search results) over
 * the magnifying lens (js/map-lens-control.js). One whose place is under the
 * lens is moved to where the lens shows that place (lift, by its CSS
 * `translate`, which leaves mapbox's own `transform` alone), and every one
 * that reaches over the lens is raised above it, so the lens and the map
 * around it show the same marker or popup, once, on top of the glass. A
 * click on a marker also centers the lens on it (onPick). Kept in step every
 * frame while the lens is on.
 */
const LENS_Z = 2;

function anchorOf(item) {
    try {
        return item.getLngLat?.() || null;
    } catch {
        return null;
    }
}

function overlaps(a, b) {
    return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

export class LensOverlays {
    constructor(map, lens, lift, onPick) {
        this._map = map;
        this._lens = lens;
        this._lift = lift;
        this._onPick = onPick;
        this._touched = new Map();
        this._onClick = (e) => {
            const element = e.target.closest?.('.mapboxgl-marker');
            if (!element || e.target.closest('[class*="user-location-dot"]')) return;
            const source = (this._map._markers || []).find((m) => m.getElement() === element);
            if (source) this._onPick(source.getLngLat());
        };
        map.getContainer().addEventListener('click', this._onClick, true);
        this._tick = () => {
            this.sync();
            this._frame = requestAnimationFrame(this._tick);
        };
        this._frame = requestAnimationFrame(this._tick);
    }

    sync() {
        const map = this._map;
        const lensBox = this._lens.getBoundingClientRect();
        const items = [...(map._markers || []), ...(map._popups || [])];
        const seen = new Set();
        items.forEach((item) => {
            const element = item.getElement?.() || item._container;
            if (!element?.isConnected || element.classList.contains('marker-docked')) return;
            seen.add(element);
            const lngLat = anchorOf(item);
            const shift = lngLat ? this._lift(map.project(lngLat)) : null;
            this._place(element, shift, lensBox);
        });
        this._touched.forEach((_, element) => {
            if (!seen.has(element)) this._release(element);
        });
    }

    _place(element, shift, lensBox) {
        const record = this._touched.get(element) || { z: null, translate: null };
        const translate = shift ? `${shift[0].toFixed(1)}px ${shift[1].toFixed(1)}px` : '';
        if (element.style.translate !== translate) element.style.translate = translate;
        record.translate = translate;
        const raise = !!shift || overlaps(element.getBoundingClientRect(), lensBox);
        const current = element.style.zIndex;
        const own = current === record.z ? record.own : current;
        const z = raise ? String(LENS_Z + 1 + (Number(own) || 0)) : own;
        if (current !== z) element.style.zIndex = z;
        this._touched.set(element, { ...record, own, z });
    }

    _release(element) {
        const record = this._touched.get(element);
        this._touched.delete(element);
        if (!record) return;
        element.style.translate = '';
        if (element.style.zIndex === record.z) element.style.zIndex = record.own || '';
    }

    remove() {
        cancelAnimationFrame(this._frame);
        this._map.getContainer().removeEventListener('click', this._onClick, true);
        [...this._touched.keys()].forEach((element) => this._release(element));
    }
}
