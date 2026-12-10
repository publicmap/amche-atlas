import { el, icon } from '../console/find-rows.js';
import { createMapboxPlaceProvider } from '../search/providers/mapbox-place-provider.js';
import { createNominatimProvider } from '../search/providers/nominatim-provider.js';
import { scopeBbox, searchScope } from './search-scope.js';
import { inspectAt } from './inspect-at.js';
import { SurveySearch } from './survey-search.js';

const MIN_PLACE_QUERY = 3;
const PLACES_PER_SOURCE = 5;
const BASE_PLACE_TYPES = 'place,locality,postcode,region,district';
const STREET_ZOOM = 11;
const PLACE_ZOOM = 16;

/** The geocoder's place types for the zoom, as Find asked for them: streets, addresses and POIs only from zoom 11. */
function placeTypes(zoom) {
    return zoom >= STREET_ZOOM ? `${BASE_PLACE_TYPES},street,address,poi` : BASE_PLACE_TYPES;
}

/** Metres from the map's center: the geocoder's own `distance` (from the center it searched at), or measured. */
function placeDistance(item) {
    if (Number.isFinite(item._raw?.distance)) return item._raw.distance;
    const coords = item.geometry?.coordinates;
    const center = window.map?.getCenter();
    return coords && center && window.mapboxgl ? center.distanceTo(new window.mapboxgl.LngLat(coords[0], coords[1])) : null;
}

/** "450m" under a kilometre, otherwise to the nearest km: "12 km". */
function formatDistance(metres) {
    if (metres === null) return '';
    return metres < 1000 ? `${Math.round(metres)}m` : `${Math.round(metres / 1000).toLocaleString()} km`;
}

function placeName(item) {
    const distance = formatDistance(placeDistance(item));
    return distance ? `${item.properties.name} (${distance})` : item.properties.name;
}

function rowLabel(iconName, name) {
    const label = el('span', 'footer-row-label');
    const count = el('span', 'footer-row-count');
    label.append(icon(iconName), el('span', '', name), count);
    return { label, count };
}

function resultTab(name, sub, iconName, onClick) {
    const node = el('button', 'footer-tab footer-tab-small footer-result');
    node.type = 'button';
    node.title = sub ? `${name}, ${sub}` : name;
    const text = el('span', 'footer-tab-text');
    text.appendChild(el('span', 'footer-tab-label', name));
    if (sub) text.appendChild(el('span', 'footer-result-sub', sub));
    node.append(icon(iconName), text);
    node.addEventListener('click', onClick);
    return node;
}

/**
 * The footer search's own result row, over the Locations row: Places from the geocoder for the
 * search's words. Picking one flies there and inspects the point. In Sy No. mode the search finds
 * plots instead (`survey`, js/footer/survey-search.js), shown in the ribbon.
 */
export class SearchRows {
    constructor(search) {
        this.el = el('div', 'footer-search-rows');
        this.survey = new SurveySearch(search);
        this._places = { items: [], query: '', loading: false };
        this._placesRow = el('div', 'footer-row footer-places-row');
        this._placesLabel = rowLabel('geo', 'Places');
        this._placesTabs = el('div', 'footer-row-tabs');
        this._placesRow.append(this._placesLabel.label, this._placesTabs);
        this.el.append(this._placesRow);
        this._raw = '';
        this._survey = false;
        window.addEventListener('footer-scope-changed', () => { if (!this._survey) this.setQuery(this._raw); });
        this.render();
    }

    /** Within the view, a search follows the map: each move searches again. */
    attach(map) {
        map.on('moveend', () => {
            if (this._survey) return this.survey.follow(map);
            if (!searchScope.inView || !this._raw.trim() || scopeBbox() === this._searchedBbox) return;
            this.setQuery(this._raw, this._survey);
        });
    }

    get _provider() {
        this._placeProvider ||= createMapboxPlaceProvider({ accessToken: window.mapboxgl?.accessToken || window.searchControl?.options?.accessToken });
        return this._placeProvider;
    }

    get _nominatim() {
        this._nominatimProvider ||= createNominatimProvider();
        return this._nominatimProvider;
    }

    /**
     * Places as Find gave them: the geocoder's suggestions for the zoom's place types near the map's
     * center, then Nominatim's for the view - five of each, a name Nominatim repeats left out.
     */
    _searchPlaces(query) {
        const sources = { mapbox: query === this._places.query ? this._places.mapbox || [] : [], nominatim: query === this._places.query ? this._places.nominatim || [] : [] };
        const merge = (loading) => {
            const seen = new Set(sources.mapbox.map(item => item.properties.name.toLowerCase()));
            const extra = sources.nominatim.filter(item => !seen.has(item.properties.name.toLowerCase()));
            this._places = { ...sources, items: [...sources.mapbox.slice(0, PLACES_PER_SOURCE), ...extra.slice(0, PLACES_PER_SOURCE)], query, loading };
        };
        const pending = new Set(['mapbox', 'nominatim']);
        const done = (source) => (items) => {
            if (this._places.query !== query) return;
            sources[source] = items;
            pending.delete(source);
            merge(pending.size > 0);
            this.render();
        };
        merge(true);
        const map = window.map;
        const center = map?.getCenter();
        this._provider.search(query, { proximity: center ? `${center.lng},${center.lat}` : undefined, types: placeTypes(map?.getZoom() || 0), onResult: done('mapbox') });
        if (map) this._nominatim.search(query, { bounds: map.getBounds(), onResult: done('nominatim') });
    }

    /** Searches places for `value`, or with `survey` plots by village and survey number. */
    setQuery(value, survey = false) {
        [this._raw, this._survey] = [value, survey];
        const query = value.trim();
        this._searchedBbox = scopeBbox();
        this.survey.setQuery(value, survey);
        if (!survey && query.length >= MIN_PLACE_QUERY) this._searchPlaces(query);
        else {
            this._places = { items: [], query, loading: false };
            this._placeProvider?.cancel();
            this._nominatimProvider?.cancel();
        }
        this.render();
    }

    pickFirst() {
        if (this._survey) this.survey.pickFirst();
        else if (this._places.items.length) this._pickPlace(this._places.items[0]);
    }

    async _pickPlace(item) {
        try {
            const feature = item._searchResultType === 'mapbox-place' ? await this._provider.retrieve(item) : item;
            if (feature?.geometry?.coordinates) inspectAt(feature.geometry.coordinates, PLACE_ZOOM);
        } catch (err) {
            console.error('[footer place search]', err);
        }
    }

    _fill(tabs, count, { items, loading, query }, empty, makeTab) {
        count.textContent = items.length ? String(items.length) : '';
        const note = loading && !items.length ? 'Searching…' : (query ? empty : '');
        tabs.replaceChildren(...(items.length ? items.map(makeTab) : note ? [el('span', 'footer-row-note', note)] : []));
    }

    render() {
        this._placesRow.hidden = this._survey || this._places.query.length < MIN_PLACE_QUERY;
        this._fill(this._placesTabs, this._placesLabel.count, this._places, 'No places found', item =>
            resultTab(placeName(item), item.properties.place_name, 'geo-alt', () => this._pickPlace(item)));
    }
}
