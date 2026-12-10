import { el, icon } from '../console/find-rows.js';
import {
    detectVillageFromMapCenter, filterVillageList, findVillageEntry, getVillageCenter, getVillageList,
    parseCadastralQuery, parseVillageEntryKey, queryCadastralPlotsByVillage, villageEntryKey
} from '../cadastral-search.js';
import { inspectAt } from './inspect-at.js';
import { ResultPins } from './result-pins.js';

const STORE_KEY = 'cadastral-village';
const PLOT_LIMIT = 50;
const VILLAGE_LIMIT = 40;
const PLOT_ZOOM = 18;
const VILLAGE_ZOOM = 14;

const plotLabel = (feature) => feature.properties._surveyRaw || feature.properties.name;

function plotCard(feature) {
    const card = el('button', 'footer-chip footer-plot-card');
    card.type = 'button';
    const [village, , taluka] = feature.properties.name.split(' — ');
    const text = el('span', 'footer-chip-text');
    text.append(el('span', 'footer-chip-title', plotLabel(feature)), el('span', 'footer-chip-attrib', [village, taluka].filter(Boolean).join(', ')));
    card.append(icon('grid-3x3'), text);
    card.title = `${feature.properties.name}: show this plot`;
    return card;
}

/**
 * The search's Sy No. mode, as the console's plot search did it: plots are found within one village.
 * The tag bar holds that village - the one at the map's center, until one is picked - as a filter
 * whose close clears it; with none, the search's words find villages to pick from instead. With a
 * village, the words are its survey number and every plot found is a card in place of the maps, and
 * a labelled pin on the map (js/footer/result-pins.js) that hovers and picks along with its card.
 */
export class SurveySearch {
    constructor(search) {
        this._search = search;
        this.on = false;
        this.village = parseVillageEntryKey(sessionStorage.getItem(STORE_KEY));
        this._picked = !!this.village;
        this._raw = '';
        this._villages = [];
        this._plots = { items: [], query: '', loading: false };
        this.key = '';
        this._pins = new ResultPins();
    }

    _changed() {
        this._syncPins();
        window.dispatchEvent(new CustomEvent('footer-survey-changed'));
    }

    _syncPins() {
        if (!this.on || !this.village) return this._pins.clear();
        this._pins.set(this._plots.items.map(feature => ({
            key: feature.properties.name,
            lngLat: feature.geometry.coordinates,
            label: plotLabel(feature),
            title: feature.properties.name,
            onPick: () => inspectAt(feature.geometry.coordinates, PLOT_ZOOM)
        })));
    }

    /** Within Sy No. mode, a village not picked follows the map's center. */
    follow(map) {
        if (!this.on || this._picked) return;
        const entry = detectVillageFromMapCenter(map);
        if (!entry || villageEntryKey(entry) === (this.village && villageEntryKey(this.village))) return;
        this.village = entry;
        this.setQuery(this._raw);
    }

    setQuery(value, on = true) {
        const [entering, leaving] = [on && !this.on, !on && this.on];
        [this.on, this._raw] = [on, value.trim()];
        if (!on) return leaving && this._changed();
        if (entering && !this._picked) this.village = detectVillageFromMapCenter(window.map) || this.village;
        if (this.village) this._findPlots(this._raw);
        else this._findVillages(this._raw);
        this._changed();
    }

    async _findVillages(query) {
        this._villages = [];
        if (!query) return;
        const list = await getVillageList();
        if (this._raw !== query || this.village) return;
        const typed = parseCadastralQuery(query);
        const entry = typed && findVillageEntry(typed.village);
        if (entry) {
            this._pickVillage(entry, typed.surveyRaw);
            return;
        }
        this._villages = filterVillageList(list, query).slice(0, VILLAGE_LIMIT);
        this._changed();
    }

    _findPlots(query) {
        const { village, taluka } = this.village;
        this._plots = { items: query === this._plots.query ? this._plots.items : [], query, loading: !!query };
        if (!query) return;
        queryCadastralPlotsByVillage(village, taluka, query, PLOT_LIMIT)
            .then(items => {
                if (this._plots.query !== query || this.village?.village !== village) return;
                this._plots = { items, query, loading: false };
                this._changed();
                this._pins.fit();
            })
            .catch(err => console.error('[footer survey search]', err));
    }

    _pickVillage(entry, survey = '') {
        [this.village, this._picked] = [entry, true];
        sessionStorage.setItem(STORE_KEY, villageEntryKey(entry));
        getVillageCenter(entry.village, entry.taluka)
            .then(center => center && window.map?.flyTo({ center: [center.lon, center.lat], zoom: VILLAGE_ZOOM }))
            .catch(() => {});
        this._search.set(survey);
    }

    _clearVillage() {
        [this.village, this._picked, this._plots] = [null, true, { items: [], query: '', loading: false }];
        sessionStorage.removeItem(STORE_KEY);
        this._search.set('');
    }

    pickFirst() {
        if (this.village && this._plots.items[0]) this._pins.pick(this._plots.items[0].properties.name);
        else if (!this.village && this._villages[0]) this._pickVillage(this._villages[0]);
    }

    /** The tag bar's filters: the village, or the villages the words find. */
    chips(chip) {
        if (this.village) {
            const { village, taluka } = this.village;
            return [chip(`${village}, ${taluka}`, { iconName: 'geo', selected: true, close: true, onClick: () => this._clearVillage() })];
        }
        if (!this._raw) return [el('span', 'footer-ribbon-count', 'Type a village name to pick one')];
        if (!this._villages.length) return [el('span', 'footer-ribbon-count', 'No village matches')];
        return this._villages.map(entry => chip(`${entry.village}, ${entry.taluka}`, { iconName: 'geo', onClick: () => this._pickVillage(entry) }));
    }

    /** What the strip shows in place of maps: a card for each plot found. */
    cards() {
        const note = (text) => [el('span', 'footer-ribbon-count', text)];
        if (!this.village) return note('Pick a village, then type its survey no.');
        const { items, query, loading } = this._plots;
        if (!query) return note(`Type a survey no. in ${this.village.village}, e.g. 45/2`);
        if (!items.length) return note(loading ? 'Searching…' : 'No plots found');
        return items.map(feature => {
            const card = plotCard(feature);
            this._pins.bindCard(card, feature.properties.name);
            return card;
        });
    }

    get tagsKey() {
        return ['survey', this.village && villageEntryKey(this.village), this._raw && !this.village ? this._villages.map(villageEntryKey).join(',') || this._raw : ''].join('#');
    }

    get cardsKey() {
        return [this.tagsKey, this._plots.query, this._plots.loading, this._plots.items.map(f => f.properties.name).join(',')].join('#');
    }
}
