import { el, icon } from '../console/find-rows.js';

const switchTo = (atlasId) => window.browserControl?.switchAtlasLive(atlasId, { restore: false });

function control(className, title, content, onClick) {
    const node = el('span', className);
    node.setAttribute('role', 'button');
    node.title = title;
    node.append(content);
    node.addEventListener('click', (e) => {
        e.stopPropagation();
        onClick();
    });
    return node;
}

/** The last tabs of the bar: actions, not sections. */
export const ACTION_TABS = [
    { id: 'action:add', iconName: 'plus-lg', label: 'Add Data' },
    { id: 'action:export', iconName: 'download', label: 'Export Data' }
];

/** Runs an action tab - Add Data opens the layer creator (map-creator.html), Export Data the export panel (map-export.html); false for any other tab. */
export function runAction(id) {
    if (id === 'action:add') {
        const browser = window.browserControl;
        if (browser?._isOpen) browser.closeBrowser();
        else browser?.openCreator();
        return true;
    }
    if (id === 'action:export') {
        const exporter = window.exportControl;
        if (exporter?._isPanelOpen) exporter._hide();
        else exporter?._show();
        return true;
    }
    return false;
}

/** A filled radio at the end of the active atlas's name. */
export function activeMark() {
    const node = el('span', 'footer-tab-select is-on');
    node.title = 'The active atlas';
    return node;
}

/** An empty radio, the same size, at the end of the name of a tab that is only selected: one click makes that atlas the active one. */
export const selectControl = (atlasId) =>
    control('footer-tab-select', 'Make this the active atlas', document.createTextNode(''), () => switchTo(atlasId));

/** The same line under a tab that has no button: how many maps the atlas holds. */
export function totalLine(total) {
    const node = el('span', 'footer-tab-total');
    node.title = `${total} maps in this atlas`;
    node.append(icon('map'), String(total));
    return node;
}

/** How many places the atlas lists in its `geojson` (shown beside the line under a tab). */
export function placesLine(count) {
    const node = el('span', 'footer-tab-total');
    node.title = `${count} locations in this atlas`;
    node.append(icon('geo-alt-fill'), String(count));
    return node;
}
