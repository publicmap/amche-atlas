import { el, icon } from '../console/find-rows.js';
import { routeStore } from '../search/route-store.js';
import { routeTitle } from '../search/route-meta.js';
import { routeSymbol, routeCard } from '../console/route-card.js';
import { routeActions } from '../console/route-actions.js';

export const locTab = (id) => `loc:${id}`;
export const routeTab = (id) => `route:${id}`;
export const tabLocation = (tab) => (tab?.startsWith('loc:') ? tab.slice(4) : null);
export const tabRoute = (tab) => (tab?.startsWith('route:') ? tab.slice(6) : null);
export const markerManager = () => window.featureControl?._markerManager || null;

function coordinates(lngLat) {
    return lngLat ? `${lngLat.lat.toFixed(4)}, ${lngLat.lng.toFixed(4)}` : 'Location';
}

export function locationItems() {
    const manager = markerManager();
    if (!manager) return [];
    return [...manager._markers.entries()]
        .filter(([, m]) => m.contentEl && m.saved && !m.routeHidden && !m.viewOnly)
        .map(([id, m]) => ({
            id: locTab(id),
            icon: icon('geo-alt-fill'),
            label: manager.savedLabel(id) || coordinates(m.lngLat),
            lngLat: m.lngLat,
            saved: !!m.saved
        }));
}

export function routeItems() {
    const routes = routeStore.routes;
    return routes.map(route => ({
        id: routeTab(route.id),
        icon: routeSymbol(route, { small: true }),
        label: routeTitle(route, routes)
    }));
}

/** A row above the status bar: its name and a tab for each feature. */
export function featureRow(name, iconName, items, makeTab) {
    const row = el('div', 'footer-row');
    const tabs = el('div', 'footer-row-tabs');
    tabs.append(...items.map(makeTab));
    if (items.length) {
        const label = el('span', 'footer-row-label');
        label.append(icon(iconName), el('span', '', name), el('span', 'footer-row-count', String(items.length)));
        row.appendChild(label);
    }
    row.appendChild(tabs);
    return row;
}

export function locationPanel(markerId) {
    const host = el('div', 'footer-hosted');
    queueMicrotask(() => markerManager()?.hostMarkerPanel(markerId, host));
    return host;
}

export function routePanel(routeId, onClose) {
    const route = routeStore.routes.find(r => r.id === routeId);
    if (!route) return null;
    const host = el('div', 'footer-hosted footer-route');
    host.appendChild(routeCard(route, { open: true, onToggle: onClose }));
    routeActions.select(route.id);
    return host;
}

export function releaseRoute(routeId) {
    if (routeId) routeActions.deselect(routeId);
}
