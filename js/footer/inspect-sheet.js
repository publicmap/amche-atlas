import { el, icon, layerThumb } from '../console/find-rows.js';
import { activeLayers } from './footer-data.js';
import { markerManager } from './footer-rows.js';

const COPIED_MS = 1500;

/** A map click not yet saved as a location: what the footer inspects instead of listing it. */
export function isInspectable(m) {
    return !!m && !m.saved && !m.role && !m.viewOnly;
}

const coordinates = ({ lat, lng }) => `${lat.toFixed(5)}, ${lng.toFixed(5)}`;

function shareLink(lngLat) {
    const params = new URLSearchParams(location.search);
    params.set('selected', '');
    const zoom = (window.map?.getZoom() || 14).toFixed(2);
    return `${location.origin}${location.pathname}?${params}#${zoom}/${lngLat.lat.toFixed(6)}/${lngLat.lng.toFixed(6)}`;
}

function action(label, iconName, onClick) {
    const button = el('button', 'inspect-action');
    button.type = 'button';
    button.title = label;
    button.append(icon(iconName), el('span', 'inspect-action-label', label));
    button.addEventListener('click', onClick);
    return button;
}

function swatch(color) {
    const node = el('span', 'inspect-swatch');
    node.style.background = color;
    return node;
}

function featureBlock(manager, f, title) {
    const block = el('div', 'inspect-feature');
    const rows = manager._buildFeatureRowsHTML(f);
    if (rows) {
        block.innerHTML = rows;
        if (f.pixelHex) block.querySelector('.feature-row-value')?.prepend(swatch(f.pixelHex));
        return block;
    }
    const { fieldName, value } = manager._getBadgeLabelInfo(f);
    if (fieldName && fieldName !== title) block.appendChild(el('div', 'inspect-field', fieldName));
    const line = el('div', 'inspect-value');
    if (f.pixelHex) line.appendChild(swatch(f.pixelHex));
    line.appendChild(el('span', '', String((f.isRasterInspection ? f.featureId : value) ?? '')));
    block.appendChild(line);
    return block;
}

function layerCard(manager, layerId, features) {
    const config = manager._stateManager.getLayerConfig(layerId) || { id: layerId };
    const title = config.title || layerId;
    const card = el('section', 'inspect-card');
    const head = el('header', 'inspect-card-head');
    head.append(layerThumb(config, 20), el('span', 'inspect-card-title', title));
    if (features.length > 1) head.appendChild(el('span', 'inspect-card-count', String(features.length)));
    card.appendChild(head);
    features.forEach(f => card.appendChild(featureBlock(manager, f, title)));
    return card;
}

function missingLayers(hit) {
    return activeLayers()
        .filter(l => l.inspect !== false && l.inspect !== null && ![].concat(l.tags || []).includes('basemap'))
        .filter(l => !hit.has(l.id) && !hit.has(l._prefixedId))
        .map(l => l.title || l.id);
}

/**
 * Inspect mode: a click on the map shows what every map on it says about that point, all open at
 * once, in place of the footer's rows, ribbon and tabs. The click stays ephemeral - the next click
 * replaces it - until Save keeps it as a location. Close (or Esc) leaves inspect mode.
 */
export class InspectSheet {
    constructor({ onExit }) {
        this.onExit = onExit;
        this.id = null;
        this.el = el('div', 'inspect-sheet');
        this.el.hidden = true;
        window.addEventListener('marker-inspected', (e) => { if (e.detail?.markerId === this.id) this.render(); });
        document.addEventListener('keydown', (e) => {
            if (!this.id || e.key !== 'Escape' || e.target.closest?.('input, textarea, [contenteditable]')) return;
            this.close();
        });
        this.el.addEventListener('click', (e) => {
            const more = e.target.closest('.badge-show-all-props-btn');
            if (!more) return;
            const block = more.closest('.inspect-feature');
            block.querySelector('.badge-shown-properties').hidden = true;
            block.querySelector('.badge-all-properties').style.display = '';
            more.remove();
        });
    }

    get active() {
        return !!this.id;
    }

    /** Follows the selected marker; returns the marker just entered, if inspect mode moved to a new one. */
    sync() {
        const manager = markerManager();
        const selected = manager?._selectedMarkerId || null;
        const previous = this.id;
        if (this.id && !manager?._markers.has(this.id)) this.id = null;
        if (selected && selected !== this.id) this.id = isInspectable(manager._markers.get(selected)) ? selected : null;
        if (this.id === previous) return null;
        this.render();
        return this.id ? manager._markers.get(this.id) : null;
    }

    close() {
        const manager = markerManager();
        const m = manager?._markers.get(this.id);
        const id = this.id;
        this.id = null;
        this.render();
        if (m && !m.saved) manager.removeMarker(id);
        else if (m && manager._selectedMarkerId === id) manager._selectMarker(null);
        this.onExit();
    }

    _save() {
        const manager = markerManager();
        const m = manager?._markers.get(this.id);
        if (!m || m.saved) return;
        const name = m.address?.name || m.address?.displayName?.split(',')[0]?.trim();
        if (name) manager.setDefaultMarkerLabel(this.id, name);
        m.saved = true;
        const markerEl = m.marker.getElement();
        if (markerEl) {
            manager._syncMarkerContent(markerEl, this.id);
            manager._syncIdActions(markerEl);
        }
        manager._locationPins?.sync();
        window.urlManager?.updateURL({ updateLayers: true });
        window.dispatchEvent(new CustomEvent('marker-saved', { detail: { urlId: m.urlId } }));
        this.render();
    }

    _share(button, lngLat) {
        navigator.clipboard?.writeText(shareLink(lngLat)).then(() => {
            button.querySelector('.inspect-action-label').textContent = 'Copied';
            setTimeout(() => { button.querySelector('.inspect-action-label').textContent = 'Share'; }, COPIED_MS);
        });
    }

    _head(manager, m) {
        const head = el('div', 'inspect-head');
        const place = el('div', 'inspect-place');
        const address = m.address?.text || 'Locating…';
        place.append(
            el('span', 'inspect-place-name', m.saved ? (manager.savedLabel(this.id) || address) : address),
            el('span', 'inspect-place-sub', m.saved ? `${address} · ${coordinates(m.lngLat)}` : coordinates(m.lngLat))
        );
        const actions = el('div', 'inspect-actions');
        const save = action(m.saved ? 'Saved' : 'Save', m.saved ? 'bookmark-fill' : 'bookmark', () => this._save());
        save.disabled = m.saved;
        const share = action('Share', 'link-45deg', () => this._share(share, m.lngLat));
        const close = action('Close', 'x-lg', () => this.close());
        close.classList.add('inspect-close');
        actions.append(save, share, close);
        head.append(icon('crosshair'), place, actions);
        return head;
    }

    render() {
        const manager = markerManager();
        const m = this.id ? manager?._markers.get(this.id) : null;
        this.el.hidden = !m;
        if (!m) {
            this.el.replaceChildren();
            return;
        }
        const groups = new Map();
        manager._featuresInInspectorOrder(m.badgeFeatures || []).forEach(({ f }) => {
            if (!groups.has(f.layerId)) groups.set(f.layerId, []);
            groups.get(f.layerId).push(f);
        });
        const nodes = [this._head(manager, m)];
        if (groups.size) {
            const cards = el('div', 'inspect-cards');
            groups.forEach((features, layerId) => cards.appendChild(layerCard(manager, layerId, features)));
            nodes.push(cards);
        }
        const missing = missingLayers(new Set(groups.keys()));
        if (missing.length) nodes.push(el('div', 'inspect-missing', `Nothing here from: ${missing.join(' · ')}`));
        this.el.replaceChildren(...nodes);
    }
}
