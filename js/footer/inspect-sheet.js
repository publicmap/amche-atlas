import { el, icon } from '../console/find-rows.js';
import { activeLayers } from './footer-data.js';
import { markerManager } from './footer-rows.js';
import { inspectCard } from './inspect-card.js';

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

/** A button in the inspect bar, drawn as the locations row's tabs are. */
function action(label, iconName, onClick, className = '') {
    const button = el('button', `footer-tab footer-tab-small inspect-action ${className}`.trim());
    button.type = 'button';
    button.title = label;
    button.append(icon(iconName), el('span', 'footer-tab-label inspect-action-label', label));
    button.addEventListener('click', onClick);
    return button;
}

function missingLayers(hit) {
    return activeLayers()
        .filter(l => l.inspect !== false && l.inspect !== null && ![].concat(l.tags || []).includes('basemap'))
        .filter(l => !hit.has(l.id) && !hit.has(l._prefixedId))
        .map(l => l.title || l.id);
}

/**
 * Inspect mode: a click on the map shows what every map on it says about that point, all open at
 * once, in place of the footer's rows, ribbon and tabs. Its bar is drawn as the locations row - the
 * point a selected location tab, then Save, Share and Close - and under it, in the layer ribbon's
 * amber band, a card per map led by that map's chip (js/footer/inspect-card.js), with the maps
 * that have nothing here as chips in the band's filter row. The click stays ephemeral - the next
 * click replaces it - until Save keeps it as a location. Close (or Esc) leaves inspect mode.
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
            if (this.el.closest('.is-layer-inspecting')) return;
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

    _point(manager, m) {
        const address = m.address?.text || 'Locating…';
        const point = el('button', 'footer-tab footer-tab-small is-selected inspect-point');
        point.type = 'button';
        point.title = 'Center the map here';
        const text = el('span', 'footer-tab-text');
        const name = m.saved ? (manager.savedLabel(this.id) || address) : address;
        text.append(
            el('span', 'footer-tab-label', name),
            el('span', 'footer-tab-sub inspect-point-sub', m.saved ? `${address} · ${coordinates(m.lngLat)}` : coordinates(m.lngLat))
        );
        point.append(icon(m.saved ? 'geo-alt-fill' : 'crosshair'), text);
        point.addEventListener('click', () => window.map?.easeTo({ center: m.lngLat }));
        return point;
    }

    _bar(manager, m) {
        const bar = el('div', 'footer-row inspect-bar');
        const label = el('span', 'footer-row-label');
        label.append(icon('cursor'), el('span', '', 'Inspect'));
        const save = action(m.saved ? 'Saved' : 'Save', m.saved ? 'bookmark-fill' : 'bookmark', () => this._save());
        save.disabled = m.saved;
        const share = action('Share', 'link-45deg', () => this._share(share, m.lngLat));
        const close = action('Close', 'x-lg', () => this.close(), 'inspect-close');
        close.title = 'Close ( Esc )';
        bar.append(label, this._point(manager, m), save, share, el('span', 'inspect-bar-fill'), close);
        return bar;
    }

    _ribbon(manager, groups, missing) {
        const ribbon = el('div', 'footer-ribbon inspect-ribbon');
        const tags = el('div', 'footer-tagbar inspect-tagbar');
        tags.appendChild(el('span', 'inspect-tagbar-label', groups.size ? `${groups.size} ${groups.size === 1 ? 'map' : 'maps'} here` : 'No map has anything here'));
        if (missing.length) {
            tags.append(el('span', 'footer-tag-divider'), el('span', 'inspect-tagbar-label', 'Nothing from'));
            missing.forEach(title => tags.appendChild(el('span', 'footer-tagchip inspect-missing-chip', title)));
        }
        ribbon.appendChild(tags);
        if (groups.size) {
            const cards = el('div', 'footer-ribbon-row inspect-cards');
            groups.forEach((features, layerId) => cards.appendChild(inspectCard(manager, layerId, features)));
            ribbon.appendChild(cards);
        }
        return ribbon;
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
        this.el.replaceChildren(this._bar(manager, m), this._ribbon(manager, groups, missingLayers(new Set(groups.keys()))));
    }
}
