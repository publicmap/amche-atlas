/**
 * The map footer (on unless ?footer=0, js/footer/footer-flag.js): a status bar
 * below the map - a search field (first in the tag bar) whose words search the atlases, maps, locations,
 * places (js/footer/search-rows.js) and plots at once, then a tab for the index atlas, the current
 * atlas, each atlas the maps on the map come from and the atlases in view (or those a search finds),
 * then Add Data and Export Data - with the section a tab opens above it and the selected atlas's
 * ribbon of maps. The map shrinks to make room (the
 * footer is at most 60% of the screen, the map at least 40%). A click on the
 * map turns it to inspect mode (js/footer/inspect-sheet.js) until closed; the layer editor docks in it
 * as layer inspect mode (js/footer/layer-sheet.js) until it closes.
 */
import { el, icon, imageThumb } from '../console/find-rows.js';
import { placeLine } from '../map-search-toggle.js';
import {
    atlasTab, tabAtlas, currentAtlas, activeLayers, atlasOrder, nearbyAtlases, atlasCounts, atlasName, searchAtlases
} from './footer-data.js';
import { SearchRows } from './search-rows.js';
import { FooterRibbon } from './footer-ribbon.js';
import { menuButton } from './footer-menu.js';
import { activeMark, selectControl, ACTION_TABS, runAction } from './tab-actions.js';
import { placeItems, openPlace, tabPlace, syncPlaceLayers, openPlaceFromHash } from './atlas-places.js';
import { FooterSearch, matches } from './footer-search.js';
import { InspectSheet } from './inspect-sheet.js';
import { LayerSheet } from './layer-sheet.js';
import { LocationsToggle } from './locations-toggle.js';
import { pointInScope } from './search-scope.js';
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
        this._search = new FooterSearch({ onInput: (value) => this._setQuery(value), onEnter: () => this._searchRows.pickFirst() });
        this._searchRows = new SearchRows(this._search);
        this._search.setPlace('Locating…');
        this.el = el('div', 'map-footer');
        this._body = el('div', 'footer-body');
        this._rows = el('div', 'footer-rows');
        this._locRow = el('div', 'footer-row footer-row-first');
        this._locRow.append(this._locDyn = el('div', 'footer-row-dyn'));
        this._locToggle = new LocationsToggle(() => { this._signature = ''; this.render(); });
        this._routesHost = el('div', 'footer-row-host');
        this._rows.append(this._searchRows.el, this._locRow, this._routesHost);
        this._ribbonCtl = new FooterRibbon((force) => {
            if (force) this._signature = '';
            this.render();
        }, [this._search.el, this._locToggle.el], this._searchRows.survey);
        this._ribbon = this._ribbonCtl.el;
        this._bar = el('div', 'footer-bar');
        this._tabsEl = el('div', 'footer-tabs');
        this._tabsEl.setAttribute('role', 'tablist');
        this._bar.append(menuButton(), this._tabsEl);
        this._body.setAttribute('role', 'tabpanel');
        this._inspect = new InspectSheet({ onExit: () => { this._signature = ''; this.render(); } });
        this.layerSheet = new LayerSheet((active) => {
            this._signature = '';
            this.el.classList.toggle('is-layer-inspecting', active);
            this._fit();
        });
        this.el.append(this.layerSheet.el, this._inspect.el, this._rows, this._body, this._ribbon, this._bar);
    }

    mount(map) {
        this._map = map;
        this._searchRows.attach(map);
        document.body.classList.add('has-footer');
        document.body.appendChild(this.el);
        this._atlas = currentAtlas();
        this._expanded = null;
        this._last = atlasTab(this._atlas);
        this._selectedAtlas = this._atlas;
        const openHash = () => openPlaceFromHash(currentAtlas());
        openHash();
        ['hashchange', 'atlasChanged'].forEach(name => window.addEventListener(name, openHash));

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
        this._onLocation = (e) => this._search.setPlace(placeLine(e.detail?.address) || 'This view');
        EVENTS.forEach(name => window.addEventListener(name, this._onChange));
        window.addEventListener('atlasChanged', this._onAtlas);
        window.addEventListener('mapLocationChanged', this._onLocation);
        window.addEventListener('markers-changed', this._onMarkers = () => this._markersChanged());
        map.on('click', (e) => this._onMapClick(e));
        map.on('idle', this._onChange);

        (this._observer = new ResizeObserver(() => this._fit())).observe(this.el);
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
        const [counts, shown, tabs] = [atlasCounts(layers), atlasOrder(layers), []];
        const found = this._query ? searchAtlases(this._query, this._atlas) : null;
        (found ? [...found.keys()] : [...shown, ...nearbyAtlases(shown)]).forEach((id) => {
            const meta = window.layerRegistry.getAtlasMetadata(id);
            tabs.push({
                id: atlasTab(id),
                icon: imageThumb(meta?.icon || null, 'map'),
                label: atlasName(id),
                count: found ? found.get(id).maps : counts.get(id) || 0,
                top: found?.get(id).top,
                active: id === this._atlas,
                selectable: id !== this._atlas && id === this._selectedAtlas,
                nearby: !shown.includes(id)
            });
        });
        ACTION_TABS.forEach(({ id, iconName, label }) => tabs.push({ id, icon: icon(iconName), label, className: 'footer-tab-action' }));
        return tabs;
    }

    _tab(tab) {
        const node = el('button', ['footer-tab', tab.className].filter(Boolean).join(' '));
        node.type = 'button';
        node.dataset.tab = tab.id;
        node.setAttribute('role', 'tab');
        const text = el('span', 'footer-tab-text');
        const title = el('span', 'footer-tab-title');
        title.appendChild(el('span', 'footer-tab-label', tab.count ? `${tab.label} (${tab.count})` : tab.label));
        text.appendChild(title);
        node.append(tab.icon, text);
        node.classList.toggle('is-current', !!tab.active);
        node.classList.toggle('is-nearby', !!tab.nearby);
        if (tab.id.startsWith('atlas:')) {
            if (tab.top !== undefined) text.appendChild(el('span', 'footer-tab-sub footer-tab-top', tab.top || 'No maps match'));
            if (tab.active) title.appendChild(activeMark());
            else if (tab.selectable) title.appendChild(selectControl(tabAtlas(tab.id)));
        }
        if (tab.small) node.classList.add('footer-tab-small');
        node.addEventListener('click', () => this.toggle(tab.id));
        if (tabAtlas(tab.id)) node.addEventListener('dblclick', () => window.browserControl?.switchAtlasLive(tabAtlas(tab.id), { restore: false }));
        return node;
    }

    toggle(id) {
        if (tabPlace(id) || runAction(id)) {
            if (tabPlace(id)) openPlace(id);
            return;
        }
        if (tabAtlas(id)) {
            [this._selectedAtlas, this._last, this._expanded, this._signature] = [tabAtlas(id), id, null, ''];
            this.render();
            return;
        }
        this._expanded = this._expanded === id ? null : id;
        if (this._expanded) this._last = this._expanded;
        this._signature = '';
        this.render();
    }

    _setQuery(value) {
        [this._query, this._signature] = [this._search.survey ? '' : value.trim(), ''];
        this._locToggle.searching(!!this._query);
        this._searchRows.setQuery(value, this._search.survey);
        this.render();
    }

    collapse() {
        if (!this._expanded) return false;
        [this._expanded, this._signature] = [null, ''];
        this.render();
        return true;
    }

    _panel(id) {
        if (tabLocation(id)) return locationPanel(tabLocation(id));
        if (tabRoute(id)) return routePanel(tabRoute(id), () => this.collapse());
        return null;
    }

    render() {
        const entered = this._inspect.sync();
        this._search.sync();
        this.el.classList.toggle('is-inspecting', this._inspect.active);
        if (entered) this._holdPoint(this._map.project(entered.lngLat), entered.lngLat);
        const layers = activeLayers();
        const tabs = this._tabs();
        const ribbon = this._ribbonCtl.layers(layers, this._selectedAtlas, this._query);
        const rows = this._rowItems();
        const hit = (t) => matches(this._query, t.label) && (!this._query || pointInScope(t.lngLat));
        const shown = { locations: rows.locations.filter(hit), routes: rows.routes.filter(hit) };
        const featureTabs = [...rows.locations, ...rows.routes];
        const known = new Set([...tabs, ...featureTabs].map(t => t.id));
        if (this._expanded && !known.has(this._expanded)) this._expanded = null;
        const signature = [
            tabs.map(t => `${t.id}:${t.label}:${t.count || 0}:${t.top ?? ''}:${t.active ? 1 : 0}`).join('|'),
            featureTabs.map(t => `${t.id}:${t.label}`).join('|'),
            this._ribbonCtl.key, this._selectedAtlas, this._query, this._expanded, this._last, this._atlas, this._locToggle.on
        ].join('#');
        if (signature === this._signature) return;
        this._signature = signature;

        this._tabsEl.replaceChildren(...tabs.map(tab => this._tab(tab)));
        const small = item => this._tab({ ...item, small: true });
        this._locDyn.replaceChildren(...featureRow('Locations', 'geo-alt', shown.locations, small).childNodes);
        this._locToggle.setCount(shown.locations.length);
        this._locRow.hidden = !this._locToggle.on || !shown.locations.length;
        this._routesHost.replaceChildren(...(shown.routes.length ? [featureRow('Routes', 'signpost-split', shown.routes, small)] : []));
        this.el.querySelectorAll(':scope > :not(.inspect-sheet) .footer-tab').forEach(node => {
            node.classList.toggle('is-open', node.dataset.tab === this._expanded);
            node.classList.toggle('is-selected', node.dataset.tab === this._expanded || node.dataset.tab === atlasTab(this._selectedAtlas));
            node.classList.toggle('is-last', node.dataset.tab === this._last && !this._expanded && !tabAtlas(node.dataset.tab));
            node.setAttribute('aria-selected', node.dataset.tab === this._expanded ? 'true' : 'false');
        });
        this._ribbonCtl.render(ribbon, this._selectedAtlas === this._atlas);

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
        if (!this._expanded || performance.now() - (this._autoAt || 0) < AUTO_OPEN_GUARD_MS) return;
        this.collapse();
        this._holdPoint(e.point, e.lngLat);
    }

    /** Resizes the map and pans it so `lngLat` stays at `point` - or on screen, if the footer now covers it. */
    _holdPoint(point, lngLat) {
        this._map.resize();
        const height = this._map.getContainer().clientHeight;
        const target = { x: point.x, y: Math.min(point.y, height * HOLD_MAX_Y) };
        const now = this._map.project(lngLat);
        const [dx, dy] = [now.x - target.x, now.y - target.y];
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
