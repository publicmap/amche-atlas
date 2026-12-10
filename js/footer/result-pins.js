const CARD_SELECTOR = '.footer-result-card';
const FIT_PADDING = 60;
const FIT_MAX_ZOOM = 17;

function cardFor(key) {
    return [...document.querySelectorAll(CARD_SELECTOR)].find(card => card.dataset.key === key) || null;
}

/**
 * Pins on the map for the footer's search results, each labelled, and in step with the result
 * cards in the ribbon: hovering either lights up both, and picking either selects both.
 */
export class ResultPins {
    constructor() {
        this._pins = new Map();
        this._hovered = null;
        this._selected = null;
    }

    /** Shows a pin for each of `items` (`{ key, lngLat, label, onPick }`) and removes the rest. */
    set(items) {
        const map = window.map;
        const keep = new Set(items.map(item => item.key));
        this._pins.forEach((pin, key) => {
            if (keep.has(key)) return;
            pin.marker.remove();
            this._pins.delete(key);
        });
        if (!map || !window.mapboxgl) return;
        items.forEach(item => {
            const pin = this._pins.get(item.key);
            if (pin) {
                pin.item = item;
                return;
            }
            this._pins.set(item.key, { item, marker: this._marker(item).setLngLat(item.lngLat).addTo(map) });
        });
        this._paint();
    }

    /** Brings every pin into view, unless they all are already. */
    fit() {
        const map = window.map;
        const points = [...this._pins.values()].map(pin => pin.item.lngLat);
        if (!map || !points.length) return;
        const view = map.getBounds();
        if (points.every(point => view.contains(point))) return;
        const bounds = points.reduce((box, point) => box.extend(point), new window.mapboxgl.LngLatBounds(points[0], points[0]));
        map.fitBounds(bounds, { padding: FIT_PADDING, maxZoom: FIT_MAX_ZOOM, essential: true });
    }

    clear() {
        this.set([]);
        this._selected = null;
    }

    _marker(item) {
        const node = document.createElement('button');
        node.type = 'button';
        node.className = 'footer-result-pin';
        node.title = item.title || item.label;
        const dot = document.createElement('span');
        dot.className = 'footer-result-pin-dot';
        const label = document.createElement('span');
        label.className = 'footer-result-pin-label';
        label.textContent = item.label;
        node.append(dot, label);
        node.addEventListener('mouseenter', () => this.hover(item.key, { reveal: true }));
        node.addEventListener('mouseleave', () => this.hover(null));
        node.addEventListener('click', (e) => {
            e.stopPropagation();
            this.pick(item.key);
        });
        return new window.mapboxgl.Marker({ element: node, anchor: 'left', offset: [-7, 0] });
    }

    /** Hovers a result, its pin and card both; `reveal` scrolls its card into view. */
    hover(key, { reveal = false } = {}) {
        if (key === this._hovered) return;
        this._hovered = key;
        this._paint();
        if (reveal) cardFor(key)?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
    }

    pick(key) {
        const pin = this._pins.get(key);
        if (!pin) return;
        this._selected = key;
        this._paint();
        pin.item.onPick();
    }

    /** Decorates a card for `key`: hovering it lights its pin, clicking it picks the result. */
    bindCard(card, key) {
        card.classList.add(CARD_SELECTOR.slice(1));
        card.dataset.key = key;
        card.classList.toggle('is-hover', key === this._hovered);
        card.classList.toggle('is-selected', key === this._selected);
        card.addEventListener('mouseenter', () => this.hover(key));
        card.addEventListener('mouseleave', () => this.hover(null));
        card.addEventListener('click', () => this.pick(key));
    }

    _paint() {
        this._pins.forEach((pin, key) => {
            const node = pin.marker.getElement();
            node.classList.toggle('is-hover', key === this._hovered);
            node.classList.toggle('is-selected', key === this._selected);
            node.style.zIndex = key === this._hovered || key === this._selected ? '2' : '';
        });
        document.querySelectorAll(CARD_SELECTOR).forEach(card => {
            card.classList.toggle('is-hover', card.dataset.key === this._hovered);
            card.classList.toggle('is-selected', card.dataset.key === this._selected);
        });
    }
}
