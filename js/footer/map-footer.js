/**
 * The map footer (on unless ?footer=0, js/footer/footer-flag.js): a status bar
 * below the map - a search field that filters what the tabs list (not a tab
 * itself), then a tab for the index atlas, the current atlas and each
 * atlas the maps on the map come from, then Data - with the section a tab
 * opens above it. The map shrinks to make room: the footer is never taller
 * than 60% of the screen, the map never shorter than 40%. A click on the map
 * folds the open section but the tab stays marked as the last one, so one
 * click brings it back. The current atlas's tab is always marked, with a
 * ribbon of its maps and their switches over the bar, whose More button
 * opens the atlas's whole list.
 */
import { el, icon, imageThumb } from '../console/find-rows.js';
import { placeLine } from '../map-search-toggle.js';
import {
    DATA_TAB, atlasTab, tabAtlas, currentAtlas, activeLayers, atlasOrder, atlasCounts, ribbonLayers, atlasName
} from './footer-data.js';
import { atlasPanel, dataPanel, ribbonChip } from './footer-panels.js';
import { placeItems, openPlace, tabPlace, syncPlaceLayers, openPlaceFromHash } from './atlas-places.js';
import { FooterSearch, matches, layerMatches } from './footer-search.js';
import {
    locTab, tabLocation, tabRoute, markerManager, locationItems, routeItems, featureRow, locationPanel, routePanel, releaseRoute
} from './footer-rows.js';

const EVENTS = ['layersInitialized', 'layer-toggled', 'urlUpdated', 'atlasChanged', 'routes-changed', 'marker-saved'];
const CLICK_WINDOW_MS = 400;
const AUTO_OPEN_GUARD_MS = 150;
const HOLD_MAX_Y = 0.7;

export class MapFooter {
    constructor() {
        this._map = null;
        this._expanded = null;
        this._last = null;
        this._signature = '';
        this._query = '';
        this._search = new FooterSearch({ onFocus: () => this._searchFocused(), onInput: (value) => this._setQuery(value) });
        this._search.setPlace('Locating…');
        this.el = el('div', 'map-footer');
        this._body = el('div', 'footer-body');
        this._rows = el('div', 'footer-rows');
        this._ribbon = el('div', 'footer-ribbon');
        this._bar = el('div', 'footer-bar');
        this._tabsEl = el('div', 'footer-tabs');
        this._tabsEl.setAttribute('role', 'tablist');
        this._bar.append(this._search.el, this._tabsEl);
        this._body.setAttribute('role', 'tabpanel');
        this.el.append(this._rows, this._body, this._ribbon, this._bar);
    }

    mount(map) {
        this._map = map;
        document.body.classList.add('has-footer');
        document.body.appendChild(this.el);
        this._atlas = currentAtlas();
        this._expanded = null;
        this._last = atlasTab(this._atlas);
        this._more = false;
        this._selectedAtlas = this._atlas;
        openPlaceFromHash(this._atlas);
        window.addEventListener('hashchange', () => openPlaceFromHash(currentAtlas()));
        window.addEventListener('atlasChanged', () => openPlaceFromHash(currentAtlas()));

        this._onChange = () => {
            clearTimeout(this._timer);
            this._timer = setTimeout(() => this.render(), 120);
        };
        this._onAtlas = () => {
            const old = atlasTab(this._atlas);
            this._atlas = currentAtlas();
            if (this._selectedAtlas === tabAtlas(old)) this._selectedAtlas = this._atlas;
            if (this._expanded === old) this._expanded = atlasTab(this._atlas);
            if (this._last === old) this._last = atlasTab(this._atlas);
            this._onChange();
        };
        this._onLocation = (e) => {
            this._search.setPlace(placeLine(e.detail?.address) || 'This view');
        };
        EVENTS.forEach(name => window.addEventListener(name, this._onChange));
        window.addEventListener('atlasChanged', this._onAtlas);
        window.addEventListener('mapLocationChanged', this._onLocation);
        this._onMarkers = () => this._markersChanged();
        window.addEventListener('markers-changed', this._onMarkers);
        map.on('click', (e) => this._onMapClick(e));
        map.on('idle', this._onChange);

        this._observer = new ResizeObserver(() => this._fit());
        this._observer.observe(this.el);
        this.render();
        this._fit();
    }

    _rowItems() {
        const manager = markerManager();
        if (manager && !manager._footerHosting) {
            manager._footerHosting = true;
            manager._layoutDockedPanels();
        }
        return { locations: [...locationItems(), ...placeItems(this._selectedAtlas)], routes: routeItems() };
    }

    _tabs() {
        const layers = activeLayers();
        const counts = atlasCounts(layers);
        const tabs = [];
        atlasOrder(layers).forEach(id => {
            const meta = window.layerRegistry.getAtlasMetadata(id);
            tabs.push({
                id: atlasTab(id),
                icon: imageThumb(meta?.icon || null, 'map'),
                label: atlasName(id),
                count: counts.get(id) || 0,
                active: id === this._atlas
            });
        });
        tabs.push({ id: DATA_TAB, icon: icon('database'), label: 'Data', className: 'footer-tab-data' });
        return tabs;
    }

    _tab(tab) {
        const node = el('button', ['footer-tab', tab.className].filter(Boolean).join(' '));
        node.type = 'button';
        node.dataset.tab = tab.id;
        node.setAttribute('role', 'tab');
        const text = el('span', 'footer-tab-text');
        text.appendChild(el('span', 'footer-tab-label', tab.label));
        if (tab.count) text.appendChild(el('span', 'footer-tab-count', `${tab.count} on`));
        node.append(tab.icon, text);
        node.classList.toggle('is-current', !!tab.active);
        if (tab.small) node.classList.add('footer-tab-small');
        node.addEventListener('click', () => this.toggle(tab.id));
        return node;
    }

    toggle(id) {
        if (tabPlace(id)) {
            openPlace(id);
            return;
        }
        this._expanded = this._expanded === id ? null : id;
        if (this._expanded) this._more = false;
        if (this._expanded) this._last = this._expanded;
        if (tabAtlas(this._expanded)) this._selectedAtlas = tabAtlas(this._expanded);
        this._signature = '';
        this.render();
    }

    _searchFocused() {
        if (this._expanded || this._more) return;
        const last = this._last && this._last !== DATA_TAB ? this._last : atlasTab(this._atlas);
        this.toggle(last);
    }

    _setQuery(value) {
        this._query = value.trim();
        this._signature = '';
        this.render();
    }

    toggleMore() {
        this._more = !this._more;
        if (this._more) this._expanded = null;
        this._signature = '';
        this.render();
    }

    collapse() {
        if (!this._expanded && !this._more) return false;
        this._expanded = null;
        this._more = false;
        this._signature = '';
        this.render();
        return true;
    }

    _panel(id) {
        if (tabLocation(id)) return locationPanel(tabLocation(id));
        if (tabRoute(id)) return routePanel(tabRoute(id), () => this.collapse());
        if (id === DATA_TAB) return dataPanel(this._query);
        const atlas = tabAtlas(id);
        return atlas ? atlasPanel(atlas, this._query) : null;
    }

    render() {
        const layers = activeLayers();
        const tabs = this._tabs();
        const ribbon = ribbonLayers(layers, this._selectedAtlas).filter(layer => layerMatches(layer, this._query));
        const rows = this._rowItems();
        const shown = { locations: rows.locations.filter(t => matches(this._query, t.label)), routes: rows.routes.filter(t => matches(this._query, t.label)) };
        const featureTabs = [...rows.locations, ...rows.routes];
        const known = new Set([...tabs, ...featureTabs].map(t => t.id));
        if (this._expanded && !known.has(this._expanded)) this._expanded = null;
        const signature = [
            tabs.map(t => `${t.id}:${t.label}:${t.count || 0}:${t.active ? 1 : 0}`).join('|'),
            featureTabs.map(t => `${t.id}:${t.label}`).join('|'),
            ribbon.map(l => l._prefixedId || l.id).join(','), this._selectedAtlas, this._more, this._query, this._expanded, this._last, this._atlas
        ].join('#');
        if (signature === this._signature) return;
        this._signature = signature;

        this._tabsEl.replaceChildren(...tabs.map(tab => this._tab(tab)));
        const rowNodes = [
            shown.locations.length && featureRow('Locations', 'geo-alt', shown.locations, item => this._tab({ ...item, small: true })),
            shown.routes.length && featureRow('Routes', 'signpost-split', shown.routes, item => this._tab({ ...item, small: true }))
        ].filter(Boolean);
        this._rows.replaceChildren(...rowNodes);
        this._rows.hidden = !rowNodes.length;
        this.el.querySelectorAll('.footer-tab').forEach(node => {
            node.classList.toggle('is-open', node.dataset.tab === this._expanded);
            node.classList.toggle('is-last', node.dataset.tab === this._last && !this._expanded);
            node.setAttribute('aria-selected', node.dataset.tab === this._expanded ? 'true' : 'false');
        });
        this._renderRibbon(ribbon);

        const manager = markerManager();
        manager?._markers.forEach((m, id) => { if (m.hosted) manager.releaseMarkerPanel(id); });
        const openRoute = tabRoute(this._expanded);
        if (this._openRoute && this._openRoute !== openRoute) releaseRoute(this._openRoute);
        this._openRoute = openRoute;
        const panel = this._expanded ? this._panel(this._expanded) : null;
        this._body.replaceChildren(...(panel ? [panel] : []));
        this._body.hidden = !panel;
        this.el.classList.toggle('is-open', !!panel);
    }

    _renderRibbon(ribbon) {
        const chips = el('div', 'footer-ribbon-chips');
        chips.append(...ribbon.map(ribbonChip));
        const more = el('button', 'footer-ribbon-more');
        more.type = 'button';
        more.setAttribute('aria-expanded', String(this._more));
        more.append(el('span', '', this._more ? 'Less' : 'More'), icon(this._more ? 'chevron-down' : 'chevron-up'));
        more.addEventListener('click', () => this.toggleMore());
        const row = el('div', 'footer-ribbon-row');
        row.append(chips, more);
        const nodes = this._more ? [el('div', 'footer-ribbon-list'), row] : [row];
        if (this._more) nodes[0].appendChild(atlasPanel(this._selectedAtlas, this._query));
        this._ribbon.classList.toggle('is-expanded', this._more);
        this._ribbon.replaceChildren(...nodes);
    }

    _markersChanged() {
        const selected = markerManager()?._selectedMarkerId || null;
        syncPlaceLayers([this._selectedAtlas, this._atlas]);
        if (!selected) this._selected = null;
        else if (selected !== this._selected && this._autoOpen(locTab(selected))) this._selected = selected;
        this._onChange();
    }

    /** A location selected on the map opens its tab, the map holding the clicked point where it was. */
    _autoOpen(tab) {
        if (!locationItems().some(item => item.id === tab)) return false;
        if (this._expanded === tab) return true;
        const click = this._lastClick && performance.now() - this._lastClick.t < CLICK_WINDOW_MS ? this._lastClick : null;
        this._autoAt = performance.now();
        this._expanded = this._last = tab;
        this._signature = '';
        this.render();
        if (click) this._holdPoint(click.point, click.lngLat);
        return true;
    }

    _onMapClick(e) {
        this._lastClick = { point: e.point, lngLat: e.lngLat, t: performance.now() };
        if ((!this._expanded && !this._more) || performance.now() - (this._autoAt || 0) < AUTO_OPEN_GUARD_MS) return;
        this.collapse();
        this._holdPoint(e.point, e.lngLat);
    }

    /** Resizes the map and pans it so `lngLat` stays at `point` - or on screen, if the footer now covers it. */
    _holdPoint(point, lngLat) {
        this._map.resize();
        const height = this._map.getContainer().clientHeight;
        const target = { x: point.x, y: Math.min(point.y, height * HOLD_MAX_Y) };
        const now = this._map.project(lngLat);
        const dx = now.x - target.x;
        const dy = now.y - target.y;
        if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) this._map.panBy([dx, dy], { animate: false });
    }

    _fit() {
        cancelAnimationFrame(this._frame);
        this._frame = requestAnimationFrame(() => this._map?.resize());
        this._map?.resize();
    }

    destroy() {
        EVENTS.forEach(name => window.removeEventListener(name, this._onChange));
        window.removeEventListener('atlasChanged', this._onAtlas);
        window.removeEventListener('mapLocationChanged', this._onLocation);
        window.removeEventListener('markers-changed', this._onMarkers);
        this._observer?.disconnect();
        document.body.classList.remove('has-footer');
        this.el.remove();
    }
}
