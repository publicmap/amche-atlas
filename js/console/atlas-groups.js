/**
 * Find's default list (js/layer-stack-strip.js): the maps on the map, grouped
 * under a row for each atlas they come from, the index atlas first and the
 * rest as their maps are placed. The current atlas's group is open and the
 * others are collapsed accordion rows - one is open at a time, and opening one
 * scrolls to it. Each row sticks to the top of the list while its group is in
 * view; search results use the same head (atlasHead). A group ends with a scrollable row of cards, one
 * for every `basemap` map of its atlas, each a one-click on/off switch.
 */
import { headerImageCss } from '../header-image.js';
import { el, icon, imageThumb, layerThumb } from './find-rows.js';
import { layerEye, atlasLayers, atlasName } from './find-browse.js';
import { LayerOrderManager } from '../layer-order-manager.js';

function basemapCard(layer) {
    const eye = layerEye(layer);
    const node = el('div', 'atlas-basemap-card');
    node.setAttribute('role', 'button');
    node.tabIndex = 0;
    node.title = layer.title || layer.id;
    node.append(layerThumb(layer, 28), el('span', 'atlas-basemap-title', layer.title || layer.id), eye);
    node.addEventListener('click', () => eye.click());
    node.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target === node) {
            e.preventDefault();
            eye.click();
        }
    });
    return node;
}

function basemapFooter(atlasId) {
    const layers = atlasLayers(atlasId).filter(layer => LayerOrderManager.isBasemap(layer));
    if (!layers.length) return null;
    const footer = el('div', 'atlas-basemaps');
    const list = el('div', 'atlas-basemap-list');
    list.append(...layers.map(basemapCard));
    footer.append(el('div', 'atlas-basemaps-label', 'Basemaps'), list);
    return footer;
}

/** An atlas's row: its icon, name and a line under it. `tag` is the element, a button when it opens its group. */
export function atlasHead(id, subtitle, tag = 'button') {
    const meta = window.layerRegistry?.getAtlasMetadata(id);
    const head = el(tag, 'atlas-group-head');
    if (tag === 'button') head.type = 'button';
    const text = el('span', 'atlas-group-text');
    text.append(el('span', 'atlas-group-name', atlasName(id)), el('span', 'atlas-group-count', subtitle));
    head.append(imageThumb(meta?.icon || null, 'map'), text);
    if (meta?.headerImage) head.style.setProperty('--head-image', headerImageCss(meta.headerImage));
    return head;
}

export class AtlasGroups {
    constructor() {
        this._open = undefined;
        this._current = null;
        this._host = null;
    }

    _isOpen(id) {
        return (this._open === undefined ? this._current : this._open) === id;
    }

    /** @param {Map<string, HTMLElement[]>} buckets - each atlas's map rows, in order */
    mount(host, buckets, current, { onDetails = null } = {}) {
        this._host = host;
        this._onDetails = onDetails;
        if (current !== this._current) {
            this._current = current;
            this._open = undefined;
        }
        host.querySelectorAll(':scope > .atlas-group').forEach(node => node.remove());
        const ids = [...new Set([...(buckets.has('index') ? ['index'] : []), current, ...buckets.keys()])];
        ids.forEach(id => host.appendChild(this._group(id, buckets.get(id) || [])));
    }

    _group(id, items) {
        const section = el('section', 'atlas-group');
        section.dataset.atlas = id;
        section.dataset.section = `atlas:${id}`;
        const head = atlasHead(id, `${items.length} on the map`);
        const chevron = icon('chevron-right');
        chevron.classList.add('atlas-group-chevron');
        if (id === this._current && this._onDetails) {
            const details = el('span', 'atlas-group-details');
            details.title = 'About this atlas, and the others';
            details.setAttribute('role', 'button');
            details.appendChild(icon('info-circle'));
            details.addEventListener('click', (e) => {
                e.stopPropagation();
                this._onDetails();
            });
            head.appendChild(details);
        }
        head.appendChild(chevron);
        head.addEventListener('click', () => this._toggle(id));
        const body = el('div', 'atlas-group-body');
        body.append(...items);
        const footer = basemapFooter(id);
        if (footer) body.appendChild(footer);
        section.append(head, body);
        this._paint(section, this._isOpen(id));
        return section;
    }

    _paint(section, on) {
        section.classList.toggle('open', on);
        section.querySelector(':scope > .atlas-group-body').hidden = !on;
        section.querySelector(':scope > .atlas-group-head').setAttribute('aria-expanded', String(on));
    }

    _toggle(id) {
        const wasOpen = this._isOpen(id);
        this._open = wasOpen ? '' : id;
        const sections = [...this._host.querySelectorAll(':scope > .atlas-group')];
        sections.forEach(section => this._paint(section, this._isOpen(section.dataset.atlas)));
        if (wasOpen) return;
        const target = sections.find(section => section.dataset.atlas === id);
        // Scrolls only Find's list: scrollIntoView would also move the console and the page
        const body = this._host.closest('.console-find-body');
        requestAnimationFrame(() => {
            if (!target || !body) return;
            const top = target.getBoundingClientRect().top - body.getBoundingClientRect().top + body.scrollTop;
            body.scrollTo({ top, behavior: 'smooth' });
        });
    }
}
