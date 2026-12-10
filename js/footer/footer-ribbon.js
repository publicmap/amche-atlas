import { el, icon } from '../console/find-rows.js';
import { layerRow, isLayerActive } from '../console/find-browse.js';
import { layerStarred } from '../console/layer-star.js';
import { filterByTags, tagCounts } from '../console/tag-filter.js';
import { onStarredChange } from '../starred-layers.js';
import { activeMapHistory } from '../active-map-history.js';
import { atlasLayers, ribbonLayers } from './footer-data.js';
import { ribbonChip } from './footer-panels.js';
import { layerMatches } from './footer-search.js';

const keyOf = (layer) => layer._prefixedId || layer.id;
const MODES = [['starred', 'Starred', 'star-fill'], ['recent', 'Recent', 'clock-history'], ['all', 'All', 'collection']];

/**
 * The strip above the tabs: the maps of the selected atlas tab as chips (or, in list view, as rows), and
 * under them a row of filters: `lead` (the footer's search), then starred (the default), recent, all, then
 * the atlas's tags. Picking a tag replaces the row with that tag - with a close button - and the tags
 * within it, so the tag tree is walked a level at a time. `lead` is never re-rendered, so it keeps focus.
 */
export class FooterRibbon {
    constructor(onChange, lead = null) {
        this.onChange = onChange;
        this.el = el('div', 'footer-ribbon');
        this._list = el('div', 'footer-ribbon-list');
        this._row = el('div', 'footer-ribbon-row');
        this._tagbar = el('div', 'footer-tagbar');
        this._tags = el('div', 'footer-tagbar-tags');
        this._tagbar.append(...(lead ? [lead] : []), this._tags);
        this.el.append(this._list, this._row, this._tagbar);
        this.mode = 'starred';
        this.path = [];
        this.list = false;
        this.atlas = null;
        this.key = '';
        onStarredChange(() => this.onChange());
    }

    reset() {
        this.mode = 'starred';
        this.path = [];
        this.list = false;
    }

    setList(on) {
        this.list = on;
        this.onChange(true);
    }

    /** The maps this strip shows for `atlas`, and a key that changes when it or its filters do. */
    layers(active, atlas, query) {
        if (atlas !== this.atlas) {
            this.atlas = atlas;
            this.reset();
        }
        const all = atlasLayers(atlas);
        const on = new Set(active.map(keyOf));
        let shown;
        if (this.path.length) shown = filterByTags(all, this.path);
        else if (this.mode === 'all') shown = all;
        else if (this.mode === 'recent') {
            const byKey = new Map(all.map(layer => [keyOf(layer), layer]));
            shown = activeMapHistory.list(atlas).map(id => byKey.get(id)).filter(layer => layer && !isLayerActive(layer) && !on.has(keyOf(layer)));
        } else {
            const starred = all.filter(layer => layerStarred(layer));
            shown = [...new Map([...ribbonLayers(active, atlas), ...starred].map(layer => [keyOf(layer), layer])).values()];
        }
        this._all = all;
        shown = shown.filter(layer => layerMatches(layer, query));
        this.key = [this.mode, this.path.join('>'), this.list, all.length, shown.map(keyOf).join(',')].join('#');
        return shown;
    }

    _chip(label, { count, selected, close, iconName, onClick }) {
        const node = el('button', `footer-tagchip${selected ? ' is-selected' : ''}`);
        node.type = 'button';
        node.setAttribute('aria-pressed', String(!!selected));
        if (iconName) node.appendChild(icon(iconName));
        node.appendChild(el('span', '', label));
        if (count !== undefined) node.appendChild(el('span', 'footer-tagchip-count', String(count)));
        if (close) node.appendChild(icon('x'));
        node.addEventListener('click', onClick);
        return node;
    }

    _tagBar() {
        const bar = el('div', 'footer-tagbar-tags');
        const go = (mode, path = []) => {
            this.mode = mode;
            this.path = path;
            this.onChange(true);
        };
        if (!this.path.length) {
            MODES.forEach(([id, label, iconName]) => bar.appendChild(this._chip(label, { iconName, selected: this.mode === id, onClick: () => go(id) })));
            bar.appendChild(el('span', 'footer-tag-divider'));
        } else {
            this.path.forEach((tag, level) => {
                const last = level === this.path.length - 1;
                bar.appendChild(this._chip(tag, { selected: true, close: last, onClick: () => go(this.mode, this.path.slice(0, last ? level : level + 1)) }));
            });
            bar.appendChild(el('span', 'footer-tag-divider'));
        }
        const level = this.path.length;
        tagCounts(filterByTags(this._all, this.path), level).forEach(([tag, count]) =>
            bar.appendChild(this._chip(tag, { count, onClick: () => go(this.mode, [...this.path, tag]) })));
        return bar;
    }

    render(shown, activeAtlas = false) {
        const toggle = el('button', 'footer-ribbon-more');
        toggle.type = 'button';
        toggle.title = this.list ? 'Show as a ribbon' : 'Show as a list';
        toggle.setAttribute('aria-pressed', String(this.list));
        toggle.append(icon(this.list ? 'layout-three-columns' : 'list-ul'));
        toggle.addEventListener('click', () => this.setList(!this.list));
        const chips = el('div', 'footer-ribbon-chips');
        if (this.list) chips.appendChild(el('span', 'footer-ribbon-count', `${shown.length} maps`));
        else chips.append(...shown.map(ribbonChip));
        this._row.replaceChildren(chips, toggle);
        this._list.hidden = !this.list;
        this._list.replaceChildren(...(this.list ? shown.map(layer => layerRow(layer)) : []));
        const tags = this._tagBar();
        this._tags.replaceWith(tags);
        this._tags = tags;
        this.el.classList.toggle('is-expanded', this.list);
        this.el.classList.toggle('is-active-atlas', activeAtlas);
    }
}
