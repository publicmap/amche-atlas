import { el, icon } from '../console/find-rows.js';
import { isLayerActive } from '../console/find-browse.js';
import { layerStarred } from '../console/layer-star.js';
import { filterByTags, tagCounts } from '../console/tag-filter.js';
import { onStarredChange } from '../starred-layers.js';
import { activeMapHistory } from '../active-map-history.js';
import { atlasLayers, ribbonLayers } from './footer-data.js';
import { ribbonChip } from './footer-panels.js';
import { atlasToggle } from './atlas-toggle.js';
import { layerMatches } from './footer-search.js';
import { layerInScope, layerInView, searchScope } from './search-scope.js';

const keyOf = (layer) => layer._prefixedId || layer.id;
const MODES = [['all', 'All Maps', 'collection'], ['starred', 'Active', 'check2-square'], ['recent', '', 'clock-history', 'Recent: maps turned off since']];

/**
 * The strip above the tabs: a checkbox over all the selected atlas tab's maps (js/footer/atlas-toggle.js), its maps as chips, and
 * over them a row of filters: `lead` (the footer's search and Locations), then All Maps, Active (the default: the maps on, any
 * switched off since, and the starred ones), Recent (an icon), then
 * the atlas's tags. Picking a tag replaces the row with that tag - with a close button - and the tags
 * within it, so the tag tree is walked a level at a time. While searching, the filters give way to one
 * Current Map View toggle: off the search finds all it can, on it keeps to the map's view. In the
 * search's Sy No. mode (`survey`) its village filter and plot cards take the place of both. `lead` is never re-rendered, so it keeps focus.
 */
export class FooterRibbon {
    constructor(onChange, lead = null, survey = null) {
        this.onChange = onChange;
        this.survey = survey;
        window.addEventListener('footer-survey-changed', () => this.onChange(true));
        this.el = el('div', 'footer-ribbon');
        this._row = el('div', 'footer-ribbon-row');
        this._tagbar = el('div', 'footer-tagbar');
        this._tags = el('div', 'footer-tagbar-tags');
        this._tagbar.append(...[].concat(lead || []), this._tags);
        this.preview = null;
        this._tagbar.addEventListener('mouseover', (e) => this._setPreview(e.target.closest?.('.footer-tagchip')?._preview || null));
        this._tagbar.addEventListener('mouseleave', () => this._setPreview(null));
        this.el.append(this._tagbar, this._row);
        this.mode = 'starred';
        this.path = [];
        this.atlas = null;
        this.key = '';
        onStarredChange(() => this.onChange());
    }

    reset() {
        this.mode = 'starred';
        this.path = [];
        this.preview = null;
        this._modeBeforeSearch = null;
    }

    /** A filter hovered in the tag bar: its maps show in the strip until the pointer moves off. */
    _setPreview(preview) {
        const key = (filter) => (filter ? `${filter.mode}>${filter.path.join('>')}` : '');
        if (key(preview) === key(this.preview)) return;
        this.preview = preview;
        this.onChange(true);
    }

    /** A search looks through all the atlas's maps; clearing it goes back to the filter picked before. */
    _searchAll(searching) {
        if (searching === !!this._modeBeforeSearch) return;
        if (searching) [this._modeBeforeSearch, this.mode, this.path] = [this.mode, 'all', []];
        else [this.mode, this._modeBeforeSearch] = [this._modeBeforeSearch, null];
    }

    _modeLayers(mode, all, active, atlas) {
        if (mode === 'all') return all;
        if (mode === 'recent') {
            const on = new Set(active.map(keyOf));
            const byKey = new Map(all.map(layer => [keyOf(layer), layer]));
            return activeMapHistory.list(atlas).map(id => byKey.get(id)).filter(layer => layer && !isLayerActive(layer) && !on.has(keyOf(layer)));
        }
        const starred = all.filter(layer => layerStarred(layer));
        return [...new Map([...ribbonLayers(active, atlas), ...starred].map(layer => [keyOf(layer), layer])).values()];
    }

    /** The maps this strip shows for `atlas` (those of the hovered filter, if any), and a key that changes when it or its filters do. */
    layers(active, atlas, query) {
        if (atlas !== this.atlas) {
            this.atlas = atlas;
            this.reset();
        }
        if (this.survey?.on) {
            [this._tagsKey, this.key] = [this.survey.tagsKey, this.survey.cardsKey];
            return [];
        }
        this._searching = !!query;
        this._searchAll(this._searching);
        const found = (layer) => layerMatches(layer, query);
        const match = (layer) => found(layer) && (!this._searching || layerInScope(layer));
        const all = atlasLayers(atlas);
        this._all = all.filter(match);
        this._viewCount = this._searching ? all.filter(layer => found(layer) && layerInView(layer)).length : 0;
        this._counts = new Map(MODES.map(([id]) => [id, this._modeLayers(id, all, active, atlas).filter(match).length]));
        const { mode, path } = this.preview || this;
        const shown = (path.length ? filterByTags(all, path) : this._modeLayers(mode, all, active, atlas)).filter(match);
        this._tagsKey = [this.mode, this.path.join('>'), this._searching, searchScope.inView, this._viewCount, [...this._counts.values()].join(','), this._all.map(keyOf).join(',')].join('#');
        this.key = [this._tagsKey, mode, path.join('>'), shown.map(keyOf).join(',')].join('#');
        return shown;
    }

    _chip(label, { count, selected, close, iconName, title, onClick }) {
        const node = el('button', `footer-tagchip${selected ? ' is-selected' : ''}`);
        node.type = 'button';
        if (title) node.title = title;
        node.setAttribute('aria-pressed', String(!!selected));
        if (iconName) node.appendChild(icon(iconName));
        if (label) node.appendChild(el('span', '', label));
        if (count !== undefined) node.appendChild(el('span', 'footer-tagchip-count', `(${count})`));
        if (close) node.appendChild(icon('x'));
        node.addEventListener('click', onClick);
        return node;
    }

    _tagBar() {
        const bar = el('div', 'footer-tagbar-tags');
        bar.appendChild(el('span', 'footer-tag-divider'));
        if (this._searching) {
            const on = searchScope.inView;
            bar.appendChild(this._chip('Current Map View', {
                iconName: 'bounding-box', count: this._viewCount, selected: on,
                onClick: () => {
                    searchScope.set(!on);
                    this.onChange(true);
                }
            }));
            return bar;
        }
        const go = (mode, path = []) => {
            this.mode = mode;
            this.path = path;
            this.preview = null;
            this.onChange(true);
        };
        const add = (chip, mode, path) => {
            chip._preview = { mode, path };
            bar.appendChild(chip);
        };
        if (!this.path.length) {
            MODES.filter(([id]) => id !== 'recent' || this._counts.get(id) || this.mode === id).forEach(([id, label, iconName, title]) => add(this._chip(label, { iconName, title, count: this._counts.get(id), selected: this.mode === id, onClick: () => go(id) }), id, []));
            bar.appendChild(el('span', 'footer-tag-divider'));
        } else {
            this.path.forEach((tag, level) => {
                const last = level === this.path.length - 1;
                const path = this.path.slice(0, last ? level : level + 1);
                add(this._chip(tag, { selected: true, close: last, onClick: () => go(this.mode, path) }), this.mode, path);
            });
            bar.appendChild(el('span', 'footer-tag-divider'));
        }
        const level = this.path.length;
        tagCounts(filterByTags(this._all, this.path), level).forEach(([tag, count]) =>
            add(this._chip(tag, { count, onClick: () => go(this.mode, [...this.path, tag]) }), this.mode, [...this.path, tag]));
        return bar;
    }

    render(shown, activeAtlas = false) {
        const surveying = !!this.survey?.on;
        const chips = el('div', 'footer-ribbon-chips');
        chips.append(...(surveying ? this.survey.cards() : shown.length ? shown.map(layer => ribbonChip(layer)) : [el('span', 'footer-ribbon-count', 'No maps match')]));
        this._row.replaceChildren(...(surveying ? [] : [atlasToggle(this.atlas)]), chips);
        if (this._renderedTags !== this._tagsKey) {
            const tags = surveying ? el('div', 'footer-tagbar-tags') : this._tagBar();
            if (surveying) tags.append(...this.survey.chips((label, options) => this._chip(label, options)));
            this._tags.replaceWith(tags);
            this._tags = tags;
            this._renderedTags = this._tagsKey;
        }
        this.el.classList.toggle('is-active-atlas', activeAtlas);
    }
}
