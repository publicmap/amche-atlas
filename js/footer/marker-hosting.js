import * as markerRegistry from '../marker-registry.js';

const HOSTED_MAX_WIDTH = '720px';

/** Moves a marker's panel out of the map and into `host` (the footer), open, with its point still on the map. */
export function hostPanel(manager, id, host) {
    const m = manager._markers.get(id);
    if (!m?.contentEl || m.hosted) return false;
    const el = m.contentEl;
    m.hosted = { parent: el.parentNode, next: el.nextSibling, style: el.getAttribute('style') };
    Object.assign(el.style, {
        display: '', transform: 'none', width: '100%', maxWidth: HOSTED_MAX_WIDTH, clipPath: '', alignSelf: 'stretch'
    });
    host.appendChild(el);
    manager._selectMarker(id);
    manager._layoutDockedPanels();
    return true;
}

export function releasePanel(manager, id) {
    const m = manager._markers.get(id);
    if (!m?.hosted) return;
    const { parent, next, style } = m.hosted;
    m.hosted = null;
    const el = m.contentEl;
    if (style === null) el.removeAttribute('style');
    else el.setAttribute('style', style);
    if (parent?.isConnected) parent.insertBefore(el, next?.parentNode === parent ? next : null);
    manager._syncMarkerContent(m.marker.getElement(), id);
    manager._layoutDockedPanels();
}

/**
 * With the footer on, panels are not laid out in a column on the map: a
 * location's panel is hidden, showing only its point and label, until the
 * footer hosts it.
 */
export function layoutForFooter(manager, container) {
    manager._markers.forEach((m, id) => {
        if (m.role === 'route-waypoint' && !m.docked && !m.undockedByUser && m.contentEl
            && !markerRegistry.get(m.urlId)?.offset) manager._dockMarkerPanel(id);
    });
    const docked = [...manager._markers.values()].filter(m => m.docked && m.contentEl && !m.routeHidden);
    docked.forEach(m => {
        if (!m.hosted) m.contentEl.style.display = 'none';
        m.marker.getElement().style.visibility = '';
    });
    manager._renderDockedLeaders(container, docked, { lines: false });
}
