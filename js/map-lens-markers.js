/**
 * LensMarkers - copies of the main map's markers (location pins, clicked-point
 * balloons, search results) inside the magnifying lens
 * (js/map-lens-control.js), at the same places, so a marker dropped by a
 * click in the lens shows where it was clicked instead of under the lens.
 * A click on a copy is a click on its marker - on the same part of it - so
 * it selects or opens that marker rather than dropping a new one, and the
 * lens centers on it (onPick). A copy of a marker the pointer passes through
 * (the hover popup) lets it through here too. A click on a marker outside
 * the lens centers the lens on that marker as well. The copies are matched
 * to the main map's markers a few times a second.
 */
const SYNC_MS = 200;

function copyOf(element) {
    const copy = element.cloneNode(true);
    copy.classList.forEach((name) => {
        if (name.startsWith('mapboxgl-marker')) copy.classList.remove(name);
    });
    copy.style.removeProperty('transform');
    copy.style.removeProperty('opacity');
    copy.removeAttribute('id');
    return copy;
}

// The node in `source` at the place `node` has in `copy`.
function counterpart(copy, source, node) {
    const path = [];
    for (let n = node; n && n !== copy; n = n.parentElement) path.unshift([...n.parentElement.children].indexOf(n));
    return path.reduce((n, i) => n?.children[i] || n, source);
}

export class LensMarkers {
    constructor(map, lensMap, onPick) {
        this._map = map;
        this._lens = lensMap;
        this._onPick = onPick;
        this._copies = new Map();
        this._timer = setInterval(() => this.sync(), SYNC_MS);
        this._onMainClick = (e) => {
            const element = e.target.closest?.('.mapboxgl-marker');
            if (!element || element.closest('.map-lens')) return;
            const source = (this._map._markers || []).find((m) => m.getElement() === element);
            if (source) this._onPick(source.getLngLat());
        };
        map.getContainer().addEventListener('click', this._onMainClick, true);
        this.sync();
    }

    _wire(element, source) {
        const stop = (e) => e.stopPropagation();
        ['mousedown', 'mouseup', 'pointerdown', 'pointerup', 'dblclick', 'touchstart'].forEach((type) => element.addEventListener(type, stop));
        element.addEventListener('click', (e) => {
            e.stopPropagation();
            e.preventDefault();
            const original = source.getElement();
            const target = counterpart(element, original, e.target);
            ['mousedown', 'mouseup', 'click'].forEach((type) => target.dispatchEvent(new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                view: window,
                shiftKey: e.shiftKey,
                ctrlKey: e.ctrlKey,
                altKey: e.altKey,
                metaKey: e.metaKey
            })));
            this._onPick(source.getLngLat());
        });
    }

    sync() {
        const markers = (this._map._markers || []).filter((m) => m.getElement()?.isConnected);
        const live = new Set(markers);
        this._copies.forEach((copy, source) => {
            if (!live.has(source)) {
                copy.marker.remove();
                this._copies.delete(source);
            }
        });
        markers.forEach((source) => this._mirror(source));
    }

    _mirror(source) {
        const element = source.getElement();
        const html = element.innerHTML;
        const hidden = element.style.display === 'none' || element.style.visibility === 'hidden';
        let copy = this._copies.get(source);
        if (copy && copy.html !== html) {
            copy.marker.remove();
            copy = null;
        }
        if (!copy) {
            const copyElement = copyOf(element);
            if (getComputedStyle(element).pointerEvents === 'none') copyElement.style.pointerEvents = 'none';
            else this._wire(copyElement, source);
            const marker = new mapboxgl.Marker({
                element: copyElement,
                anchor: source._anchor || 'center',
                offset: source.getOffset?.() || [0, 0]
            }).setLngLat(source.getLngLat()).addTo(this._lens);
            copy = { marker, html };
            this._copies.set(source, copy);
        } else {
            copy.marker.setLngLat(source.getLngLat());
        }
        copy.marker.getElement().style.visibility = hidden ? 'hidden' : '';
    }

    remove() {
        clearInterval(this._timer);
        this._map.getContainer().removeEventListener('click', this._onMainClick, true);
        this._copies.forEach((copy) => copy.marker.remove());
        this._copies.clear();
    }
}
