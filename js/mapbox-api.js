/**
 * MapboxAPI - Abstracts Mapbox GL JS operations for layer management
 * Handles rendering, updating, and removing different layer types on a Mapbox map
 */
import { LayerOrderManager } from './layer-order-manager.js';
import { DataUtils, GeoUtils, MapUtils } from './map-utils.js';
import { KMLConverter } from './kml-converter.js';
import { LayerConfigGenerator } from './layer-creator-ui.js';
import { OverpassLoader } from './overpass-loader.js';
import { ArcgisAPI } from './arcgis-url-api.js';
import { resolveStyleReferences } from './style-references.js';
import { installHatchPatterns } from './hatch-patterns.js';
import { OSMApi } from './osm-url-api.js';
import { MapContextMessagesControl, LOADING_ICON_HTML } from './map-context-messages-control.js';
import ConfigManager from './config-manager.js';
import { handlerLoader } from './inspection-handler-loader.js';
import { STYLE_PROPERTY_MAPPING, guessPropertyKind } from './mapbox-style-spec.js';
import { localizeTextField } from './locale-text-field.js';
import { localeManager } from './locale-manager.js';
import * as GoogleSheetsAPI from './google-sheets-api.js';
import { pmtilesArchiveUrl } from './pmtiles-source.js';
import { withColorKey, setPixelEdits } from './raster-color-key.js';
import { routeSheets } from './route-sheet-layer.js';
import { resolveGeeApp } from './gee-app.js';
import { withRendererOverrides } from './renderer-overrides.js';
import { ROUTE_STYLE, ROUTE_INSPECT } from './search/route-geojson.js';

// How many removed Overpass layers keep their fetched features around for a
// possible re-add. The creator mints a fresh layer id per import, so without a
// bound these would accumulate across a long authoring session.
const OVERPASS_CACHE_LIMIT = 10;

/**
 * Which vector layers share which map source, keyed by the map rather than by
 * the MapboxAPI instance: more than one instance exists over the same map
 * (MapFeatureStateManager builds its own - see its constructor), and they all
 * have to agree about the sources actually on it.
 * @type {WeakMap<object, {shared: Map, byGroup: Map}>}
 */
const vectorSourceRegistry = new WeakMap();

function vectorRegistryFor(map) {
    let registry = vectorSourceRegistry.get(map);
    if (!registry) {
        registry = {
            shared: new Map(),  // source key -> { sourceId, consumers:Set<groupId>, promoteId }
            byGroup: new Map()  // groupId -> the source id that group renders from
        };
        vectorSourceRegistry.set(map, registry);
    }
    return registry;
}

const COG_PROVIDER_URL = new URL('./cog-tile-provider.js', import.meta.url).href;
let _cogProviderRegistered = false;
function registerCOGProvider() {
    if (_cogProviderRegistered) return;
    if (typeof mapboxgl === 'undefined' || typeof mapboxgl.addTileProvider !== 'function') return;
    mapboxgl.addTileProvider('cog', COG_PROVIDER_URL);
    _cogProviderRegistered = true;
}

const PMTILES_PROVIDER_URL = new URL('./pmtiles-tile-provider.js', import.meta.url).href;
let _pmtilesRegistration = null;
function registerPMTilesProvider() {
    if (_pmtilesRegistration) return _pmtilesRegistration;
    if (typeof mapboxgl === 'undefined') return Promise.resolve();
    if (typeof mapboxgl.addTileProvider === 'function') {
        mapboxgl.addTileProvider('pmtiles', PMTILES_PROVIDER_URL);
        _pmtilesRegistration = Promise.resolve();
    } else if (typeof mapboxgl.addProtocol === 'function') {
        _pmtilesRegistration = import('https://cdn.jsdelivr.net/npm/pmtiles@4.5.0/+esm').then(({ Protocol }) => {
            const protocol = new Protocol();
            mapboxgl.addProtocol('pmtiles', protocol.tile);
        });
    }
    return _pmtilesRegistration || Promise.resolve();
}

function pmtilesSourceUrl(config) {
    const url = pmtilesArchiveUrl(config);
    return typeof mapboxgl.addTileProvider === 'function'
        ? { provider: 'pmtiles', url }
        : { url: `pmtiles://${url}` };
}

// Layer types drawn from a `geojson-<id>` source, whose filters are applied on the map layers.
const GEOJSON_FAMILY_TYPES = new Set(['geojson', 'arcgis', 'overpass', 'js']);

export class MapboxAPI {
    constructor(map, atlasConfig = {}) {
        this._map = map;
        // Hatch fills ("fill-pattern": "hatch|...") are drawn when a layer first asks for them.
        if (map && typeof map.on === 'function') installHatchPatterns(map);
        this._atlasConfig = atlasConfig;
        this._defaultStyles = atlasConfig.styles || {};
        this._orderedGroups = atlasConfig.orderedGroups || []; // Store ordered groups for layer positioning
        registerCOGProvider();
        registerPMTilesProvider();
        this._layerCache = new Map(); // Cache for layer configurations
        this._sourceCache = new Map(); // Cache for sources
        // Shared with every other MapboxAPI over this same map - see _acquireVectorSource
        const vectorRegistry = vectorRegistryFor(map);
        this._sharedVectorSources = vectorRegistry.shared;
        this._vectorSourceByGroup = vectorRegistry.byGroup;
        this._refreshTimers = new Map(); // Cache for refresh timers
        this._blinkTimers = new Map(); // Cache for blink timers
        this._eventListeners = new Map(); // Cache for event listeners
        this._timeBasedLayers = new Map(); // Cache for layers with time parameters
        this._overpassLoaders = new Map(); // OverpassLoader instances keyed by groupId
        this._overpassPaintSignatures = new Map(); // groupId -> geometry signature the current fill/line/circle layers were built for
        this._overpassConfigs = new Map(); // groupId -> config, for rebuilding the zoom-gate message on manual refresh
        this._overpassCaches = new Map(); // groupId -> OverpassLoader.getCache(), so a re-added layer resumes without re-querying
        this._arcgisDataCache = new Map(); // query key -> in-flight/resolved GeoJSON promise, so the creator's draft rebuilds don't re-page the service
        this._layerDataPrefetch = new Map(); // url -> in-flight/resolved GeoJSON promise, see prefetchLayerData
        this._dimSnapshots = new Map(); // groupId -> [[layerId, paintProp, originalValue]], see setLayerGroupDimmed
        this._opacityRecorder = null; // active snapshot array while a dim is being applied
        this._mosaicDateRanges = new Map(); // groupId -> {startIso, endIso} last used to register a PC mosaic search
        this._mosaicRegisteredBbox = new Map(); // groupId -> padded [w,s,e,n] a viewportBbox search is currently registered for

        // Initialize style property mapping for different layer types
        this._stylePropertyMapping = this._initializeStylePropertyMapping();

        // Set up time change event listener
        this._setupTimeChangeListener();

        // Re-register viewport-following Planetary Computer mosaic searches on pan/zoom
        this._setupMosaicViewportListener();
    }

    /**
     * Set up time change event listener
     */
    _setupTimeChangeListener() {
        // Listen for time change events from TimeControl
        const timeChangeHandler = (event) => {
            this._updateTimeBasedLayers(event.detail);
        };

        // Listen on both map container and window for maximum compatibility
        this._map.getContainer().addEventListener('timechange', timeChangeHandler);
        window.addEventListener('timechange', timeChangeHandler);

        // Store handler for cleanup
        this._timeChangeHandler = timeChangeHandler;
    }

    /**
     * Update all time-based layers with the new time selection
     * @param {Object} detail - `timechange` event detail (selectedDate, isoString,
     *   urlFormat, and for range-capable layers startIso/endIso)
     */
    _updateTimeBasedLayers(detail) {

        this._timeBasedLayers.forEach((layerInfo, groupId) => {
            const { config, visible } = layerInfo;

            if (!visible) {
                return;
            }

            try {
                this._updateLayerTime(groupId, config, detail);
            } catch (error) {
            }
        });
    }

    /**
     * Update a specific layer's time parameter
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @param {Object} detail - `timechange` event detail
     */
    _updateLayerTime(groupId, config, detail) {
        const { urlFormat, startIso, endIso } = detail;

        if (config.timeProperty) {
            this._updateVectorLayerTime(groupId, config, urlFormat);
        }

        if (config.pcMosaicSearch) {
            this._updatePlanetaryComputerMosaicRange(groupId, config, startIso, endIso);
        }

        if (!config.urlTimeParam) {
            return;
        }

        // Generate new URL with time parameter
        const newUrl = this._generateTimeBasedUrl(config.url, config.urlTimeParam, urlFormat);

        // Update the source based on layer type
        switch (config.type) {
            case 'wmts':
                this._updateWMTSLayerTime(groupId, config, newUrl);
                break;
            case 'tms':
                this._updateTMSLayerTime(groupId, config, newUrl);
                break;
            case 'wms':
                this._updateWMSLayerTime(groupId, config, newUrl);
                break;
            case 'img':
                this._updateImageLayerTime(groupId, config, newUrl);
                break;
        }
    }

    /**
     * Generate a new URL with time parameter
     * @param {string} baseUrl - Original URL
     * @param {string} timeParam - Time parameter template (e.g., "TIME={time}")
     * @param {string} timeString - Time value to insert
     * @returns {string} Updated URL
     */
    _generateTimeBasedUrl(baseUrl, timeParam, timeString) {
        // Convert ISO string to YYYY-MM-DD format for GIBS layers
        let formattedTimeString = timeString;
        if (baseUrl.includes('gibs.earthdata.nasa.gov') || baseUrl.includes('earthdata.nasa.gov')) {
            // GIBS layers expect YYYY-MM-DD format
            const date = new Date(timeString);
            const year = date.getFullYear();
            const month = String(date.getMonth() + 1).padStart(2, '0');
            const day = String(date.getDate()).padStart(2, '0');
            formattedTimeString = `${year}-${month}-${day}`;
        }

        // Replace the time placeholder in the timeParam with the formatted time
        const timeValue = timeParam.replace('{time}', formattedTimeString);

        // If the base URL already has the time parameter, replace it
        if (baseUrl.includes(timeParam.split('=')[0] + '=')) {
            // Find and replace existing time parameter
            const timeParamKey = timeParam.split('=')[0];
            const urlParts = baseUrl.split('&');
            const updatedParts = urlParts.map(part => {
                if (part.includes(timeParamKey + '=')) {
                    return timeValue;
                }
                return part;
            });
            return updatedParts.join('&');
        } else {
            // Add new time parameter
            const separator = baseUrl.includes('?') ? '&' : '?';
            return `${baseUrl}${separator}${timeValue}`;
        }
    }

    /**
     * Update WMTS layer with new time-based URL
     */
    _updateWMTSLayerTime(groupId, config, newUrl) {
        const sourceId = `wmts-${groupId}`;
        const source = this._map.getSource(sourceId);

        if (source) {
            // Store current config for URL conversion
            this._currentConfig = config;

            // Convert WMTS URL to XYZ tile format
            const tileUrl = this._convertWMTSToXYZ(newUrl);

            // Remove and re-add source with new URL
            const layerId = `wmts-layer-${groupId}`;
            if (this._map.getLayer(layerId)) {
                this._map.removeLayer(layerId);
            }
            this._map.removeSource(sourceId);

            // Add source with new URL
            const sourceConfig = {
                type: 'raster',
                tileSize: config.tileSize || 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22,
                tiles: [tileUrl]
            };
            this._withBboxBounds(sourceConfig, config);

            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, withColorKey(sourceConfig, config));

            // Re-add layer
            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible: true
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'wmts', null, config, this._orderedGroups));
            LayerOrderManager.logLayerStack(this._map, `After adding WMTS layer: ${config.id}`);

        }
    }

    /**
     * Debounce a Planetary Computer mosaic search re-registration so dragging
     * the time-control range sliders doesn't fire a `mosaic/register` POST
     * per tick (see CLAUDE.md's debounced-updates pattern).
     */
    _updatePlanetaryComputerMosaicRange(groupId, config, startIso, endIso) {
        if (!startIso || !endIso) return;
        this._mosaicDateRanges.set(groupId, { startIso, endIso });

        if (!this._pcMosaicDebounceTimers) this._pcMosaicDebounceTimers = new Map();
        clearTimeout(this._pcMosaicDebounceTimers.get(groupId));

        const timer = setTimeout(() => {
            this._registerPlanetaryComputerMosaicRange(groupId, config, startIso, endIso)
                .catch(error => console.warn('[MapboxAPI] Failed to update Planetary Computer mosaic range:', error));
        }, 400);
        this._pcMosaicDebounceTimers.set(groupId, timer);
    }

    /**
     * Re-register every visible layer whose `pcMosaicSearch.viewportBbox` is
     * set, using the map's current viewport instead of a fixed `bbox` — so
     * panning/zooming keeps the mosaic search scoped to what's on screen
     * rather than baking one area in at layer-creation time. Debounced on
     * `moveend` the same way date-range changes are debounced above, and
     * skipped entirely when the current view is already covered by the last
     * registered (padded) bbox — see `_registerPlanetaryComputerMosaicRange` —
     * so zooming in or nudging around inside an already-loaded area doesn't
     * fire another `mosaic/register` request.
     */
    _setupMosaicViewportListener() {
        this._map.on('moveend', () => {
            clearTimeout(this._mosaicViewportDebounceTimer);
            this._mosaicViewportDebounceTimer = setTimeout(() => {
                const bounds = this._map.getBounds();
                const viewportBbox = [bounds.getWest(), bounds.getSouth(), bounds.getEast(), bounds.getNorth()];

                this._timeBasedLayers.forEach((layerInfo, groupId) => {
                    const { config, visible } = layerInfo;
                    if (!visible || !config.pcMosaicSearch?.viewportBbox) return;

                    const registeredBbox = this._mosaicRegisteredBbox.get(groupId);
                    if (registeredBbox && this._bboxContains(registeredBbox, viewportBbox)) return;

                    const range = this._mosaicDateRanges.get(groupId);
                    if (!range) return; // no date range known yet (createLayerGroup's seed fetch is still in flight)

                    this._registerPlanetaryComputerMosaicRange(groupId, config, range.startIso, range.endIso)
                        .catch(error => console.warn('[MapboxAPI] Failed to update Planetary Computer mosaic viewport:', error));
                });
            }, 400);
        });
    }

    /** True if `inner` [w,s,e,n] lies entirely within `outer` [w,s,e,n]. */
    _bboxContains(outer, inner) {
        return inner[0] >= outer[0] && inner[1] >= outer[1] && inner[2] <= outer[2] && inner[3] <= outer[3];
    }

    /**
     * Seed `_mosaicDateRanges` for a newly created `pcMosaicSearch` layer from
     * the `datetime` range baked into its current search id, so a viewport pan
     * before the user ever touches the time-control range still has a date
     * range to re-register with. Fire-and-forget — a failure just means the
     * layer won't respond to viewport moves until the time control is used.
     */
    async _seedMosaicDateRange(groupId, config) {
        if (this._mosaicDateRanges.has(groupId)) return;
        const match = config.url.match(/\/mosaic\/([^/]+)\/tiles\//);
        if (!match) return;
        try {
            const response = await fetch(`https://planetarycomputer.microsoft.com/api/data/v1/mosaic/${match[1]}/info`);
            if (!response.ok) return;
            const info = await response.json();
            const datetime = info?.search?.search?.datetime;
            const [startIso, endIso] = typeof datetime === 'string' ? datetime.split('/') : [];
            if (startIso && endIso) this._mosaicDateRanges.set(groupId, { startIso, endIso });
        } catch (error) {
            console.warn('[MapboxAPI] Failed to seed Planetary Computer mosaic date range:', error);
        }
    }

    /**
     * Re-register the layer's Planetary Computer mosaic search with a new
     * `datetime` range, then swap the TMS source to the new search id's tile
     * URL. See js/planetary-computer-api.js for the mosaic search shape.
     */
    async _registerPlanetaryComputerMosaicRange(groupId, config, startIso, endIso) {
        const search = config.pcMosaicSearch;
        if (!search) return;

        // `viewportBbox: true` scopes the search to what's currently on screen instead
        // of a fixed area — see _setupMosaicViewportListener. Otherwise `pcMosaicSearch.bbox`
        // is normally omitted (see planetary-computer-api.js) since it would just duplicate
        // the layer's own top-level `bbox` — fall back to that, then to the active atlas's
        // own bbox (config/*.atlas.json `bbox`, or derived from `map.bounds`/`geojson` by
        // LayerRegistry._extractBbox).
        // A viewport search is registered against a *padded* bbox — 1x the current
        // viewport size on each side (i.e. a 3x3 area centered on the view) — so
        // subsequent zoom-ins or small pans inside that margin (checked in
        // _setupMosaicViewportListener via _bboxContains) reuse this same search
        // instead of firing another register call.
        let bbox;
        if (search.viewportBbox) {
            const bounds = this._map.getBounds();
            const w = bounds.getWest(), s = bounds.getSouth(), e = bounds.getEast(), n = bounds.getNorth();
            const padX = (e - w), padY = (n - s);
            bbox = [w - padX, s - padY, e + padX, n + padY];
        } else {
            const atlasBbox = window.layerRegistry?.getAtlasMetadata?.(window.layerRegistry.getCurrentAtlas?.())?.bbox;
            bbox = search.bbox || config.bbox || atlasBbox;
        }

        const response = await fetch('https://planetarycomputer.microsoft.com/api/data/v1/mosaic/register', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                collections: search.collections,
                ...(bbox && { bbox: Array.isArray(bbox) ? bbox : String(bbox).split(',').map(Number) }),
                ...(search.query && { query: search.query }),
                ...(search.sortby && { sortby: search.sortby }),
                datetime: `${startIso}/${endIso}`
            })
        });
        if (!response.ok) return;

        const result = await response.json();
        const searchId = result.searchid || result.id;
        if (!searchId) return;

        this._mosaicDateRanges.set(groupId, { startIso, endIso });
        if (search.viewportBbox) this._mosaicRegisteredBbox.set(groupId, bbox);

        const newUrl = config.url.replace(/\/mosaic\/[^/]+\/tiles\//, `/mosaic/${searchId}/tiles/`);
        config.url = newUrl;

        this._updateTMSLayerTime(groupId, config, newUrl);
    }

    /**
     * Update TMS layer with new time-based URL
     */
    _updateTMSLayerTime(groupId, config, newUrl) {
        const sourceId = `tms-${groupId}`;
        const source = this._map.getSource(sourceId);

        if (source) {
            // Remove and re-add source with new URL
            const layerId = `tms-layer-${groupId}`;
            if (this._map.getLayer(layerId)) {
                this._map.removeLayer(layerId);
            }
            this._map.removeSource(sourceId);

            let tileUrl = newUrl;

            // Wrap with proxy if configured
            if (config.proxyUrl) {
                const encodedTileUrl = encodeURIComponent(tileUrl)
                    .replace(/%7Bz%7D/g, '{z}')
                    .replace(/%7Bx%7D/g, '{x}')
                    .replace(/%7By%7D/g, '{y}');
                tileUrl = `${config.proxyUrl}?url=${encodedTileUrl}`;
                if (config.proxyReferer) {
                    const encodedReferer = encodeURIComponent(config.proxyReferer);
                    tileUrl += `&referer=${encodedReferer}`;
                }
            }

            // Add source with new URL
            const sourceConfig = {
                type: 'raster',
                tileSize: 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22,
                tiles: [tileUrl]
            };
            this._withBboxBounds(sourceConfig, config);

            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, withColorKey(sourceConfig, config));

            // Re-add layer
            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible: true
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'tms', null, config, this._orderedGroups));
            LayerOrderManager.logLayerStack(this._map, `After adding TMS layer: ${config.id}`);

        }
    }

    /**
     * Update Image layer with new time-based URL
     */
    _updateImageLayerTime(groupId, config, newUrl) {
        const source = this._map.getSource(groupId);

        if (source && source.updateImage) {
            // For image layers, update the image source
            const bounds = config.bounds || config.bbox;

            source.updateImage({
                url: newUrl,
                coordinates: [
                    [bounds[0], bounds[3]], // top-left
                    [bounds[2], bounds[3]], // top-right
                    [bounds[2], bounds[1]], // bottom-right
                    [bounds[0], bounds[1]]  // bottom-left
                ]
            });

        }
    }

    /**
     * Split a style object with optional "prefix/property" keys into ordered variants.
     *
     * Keys may be plain (e.g. "line-color") or prefixed (e.g. "overlay/line-color").
     * Each unique prefix becomes a separate variant that creates its own map layer
     * sharing the same source, allowing multi-pass cartography (e.g. casing + centerline).
     *
     * Order: keys are iterated in reverse so the first prefix encountered (= the last
     * one defined in the config) ends up on top. Mapbox renders later-added layers
     * on top, so we return variants in render order — index 0 is at the bottom.
     *
     * Example input:
     *   { "overlay/line-color": "white", "overlay/line-width": 2,
     *     "line-color": "purple", "line-width": 1 }
     *
     * Example output (rendered bottom → top):
     *   [{ prefix: "",        style: { "line-color": "purple", "line-width": 1 } },
     *    { prefix: "overlay", style: { "line-color": "white",  "line-width": 2 } }]
     */
    _parseStyleVariants(style) {
        if (!style || typeof style !== 'object') {
            return [{ prefix: '', style: {} }];
        }

        // Colours that inherit from a constant, another property or another
        // layer ("$name", "@fill-color", "@layer#fill-color") are replaced by
        // what they point at before the style is split into variants, so a
        // reference can cross variant prefixes.
        style = resolveStyleReferences(style);

        const order = []; // Order in which unique prefixes are encountered (reverse iter)
        const byPrefix = new Map(); // prefix → un-prefixed style object
        const keys = Object.keys(style);

        for (let i = keys.length - 1; i >= 0; i--) {
            const key = keys[i];
            const slashIdx = key.indexOf('/');
            const prefix = slashIdx > 0 ? key.substring(0, slashIdx) : '';
            const prop = slashIdx > 0 ? key.substring(slashIdx + 1) : key;

            if (!byPrefix.has(prefix)) {
                byPrefix.set(prefix, {});
                order.push(prefix);
            }
            byPrefix.get(prefix)[prop] = style[key];
        }

        return order.map(prefix => ({ prefix, style: byPrefix.get(prefix) }));
    }

    /**
     * Get the ID suffix used to disambiguate map layers for a style variant.
     * Base variant (empty prefix) returns '' so existing layer IDs are preserved.
     */
    /**
     * One filter from the several that can scope a GeoJSON-family layer: the
     * layer config's own `filter`, the clustering exclusion, and the style
     * variant's `<prefix>/filter`. Null when there are none.
     */
    _composeFilters(...filters) {
        const present = filters.filter(f => f !== undefined && f !== null);
        if (!present.length) return null;
        return present.length === 1 ? present[0] : ['all', ...present];
    }

    _getVariantSuffix(prefix) {
        return prefix ? `--${prefix}` : '';
    }

    /**
     * Get all variant prefixes (including '' for base) declared in a config's style.
     * Returns ['' ] when the config has no style or no prefixed keys.
     */
    _getVariantPrefixes(config) {
        if (!config || !config.style) return [''];
        return this._parseStyleVariants(config.style).map(v => v.prefix);
    }

    /**
     * Mapping of Mapbox GL style properties to layer types, from the shared
     * style-spec tables in js/mapbox-style-spec.js.
     */
    _initializeStylePropertyMapping() {
        return STYLE_PROPERTY_MAPPING;
    }

    /**
     * Create a layer group on the map
     * @param {string} groupId - Unique identifier for the layer group
     * @param {Object} config - Layer configuration object
     * @param {Object} options - Additional options
     * @returns {Promise<boolean>} - Success status
     */
    async createLayerGroup(groupId, config, options = {}) {
        try {
            const { visible = false, currentGroup = null } = options;

            if (this._pendingImport) await this._pendingImport;

            // Fill in fallback title/description/attribution derived from the
            // layer type and source URL. This ensures a minimal config (e.g. an
            // inline layer from the ?layers= URL param) still contributes
            // attribution to the source, so it appears in the attribution bar.
            config = ConfigManager.applyDefaultMetadata(config);

            // Register time-based layers
            if (config.urlTimeParam || config.timeProperty || config.pcMosaicSearch) {
                this._timeBasedLayers.set(groupId, { config, visible });
                if (config.pcMosaicSearch?.viewportBbox) {
                    this._seedMosaicDateRange(groupId, config);
                }
            }

            switch (config.type) {
                case 'style':
                    return this._createStyleLayer(groupId, config, visible);
                case 'vector':
                    return this._createVectorLayer(groupId, config, visible);
                case 'tms':
                    if (/\.pmtiles(\?|$)/.test(config.url)) await registerPMTilesProvider();
                    return this._createTMSLayer(groupId, config, visible);
                case 'gee-app': {
                    const gee = await resolveGeeApp(config);
                    config._geeName = gee.name;
                    return this._createTMSLayer(groupId, { ...config, url: gee.url }, visible);
                }
                case 'wmts':
                    return this._createWMTSLayer(groupId, config, visible);
                case 'wms':
                    return this._createWMSLayer(groupId, config, visible);
                case 'cog':
                    return this._createCOGLayer(groupId, config, visible);
                case 'geojson':
                    return this._createGeoJSONLayer(groupId, config, visible);
                case 'js':
                    return this._createJsLayer(groupId, config, visible);
                case 'routes':
                    return this._createRoutesLayer(groupId, config, visible);
                case 'overpass':
                    return this._createOverpassLayer(groupId, config, visible);
                case 'arcgis':
                    return this._createArcgisLayer(groupId, config, visible);
                case 'csv':
                    return this._createCSVLayer(groupId, config, visible);
                case 'sheet':
                    return this._createSheetLayer(groupId, config, visible);
                case 'img':
                    return this._createImageLayer(groupId, config, visible);
                case 'raster-style-layer':
                    return this._createRasterStyleLayer(groupId, config, visible);

                case 'layer-group':
                    return this._createLayerGroupToggle(groupId, config, visible);
                default:
                    console.warn(`Unknown layer type: ${config.type}`);
                    return false;
            }
        } catch (error) {
            console.error(`Error creating layer group ${groupId}:`, error);
            return false;
        }
    }

    /**
     * Update layer group visibility
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @param {boolean} visible - Visibility state
     * @returns {boolean} - Success status
     */
    updateLayerGroupVisibility(groupId, config, visible) {
        try {
            // Update time-based layer visibility tracking
            if ((config.urlTimeParam || config.timeProperty || config.pcMosaicSearch) && this._timeBasedLayers.has(groupId)) {
                const layerInfo = this._timeBasedLayers.get(groupId);
                layerInfo.visible = visible;
                this._timeBasedLayers.set(groupId, layerInfo);
            }

            switch (config.type) {
                case 'style':
                    return this._updateStyleLayerVisibility(groupId, config, visible);
                case 'vector':
                    return this._updateVectorLayerVisibility(groupId, config, visible);
                case 'tms':
                case 'gee-app':
                    return this._updateTMSLayerVisibility(groupId, config, visible);
                case 'wmts':
                    return this._updateWMTSLayerVisibility(groupId, config, visible);
                case 'wms':
                    return this._updateWMSLayerVisibility(groupId, config, visible);
                case 'cog':
                    return this._updateCOGLayerVisibility(groupId, config, visible);
                case 'geojson':
                    return this._updateGeoJSONLayerVisibility(groupId, config, visible);
                case 'js':
                    if (visible && !this._map.getSource(`geojson-${groupId}`)) return this._createJsLayer(groupId, config, visible);
                    return this._overpassLoaders.has(groupId)
                        ? this._updateOverpassLayerVisibility(groupId, config, visible)
                        : this._updateGeoJSONLayerVisibility(groupId, config, visible);
                case 'routes':
                    return this._updateGeoJSONLayerVisibility(groupId, config, visible);
                case 'overpass':
                    return this._updateOverpassLayerVisibility(groupId, config, visible);
                case 'arcgis':
                    return this._updateArcgisLayerVisibility(groupId, config, visible);
                case 'csv':
                case 'sheet':
                    return this._updateCSVLayerVisibility(groupId, config, visible);
                case 'img':
                    return this._updateImageLayerVisibility(groupId, config, visible);
                case 'raster-style-layer':
                    return this._updateRasterStyleLayerVisibility(groupId, config, visible);

                case 'layer-group':
                    return this._updateLayerGroupToggleVisibility(groupId, config, visible);
                default:
                    return false;
            }
        } catch (error) {
            console.error(`Error updating layer group visibility ${groupId}:`, error);
            return false;
        }
    }

    /**
     * Remove a layer group from the map
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @returns {boolean} - Success status
     */
    /** Redraw a raster layer's tiles with its config's colorKey and recolor (js/raster-color-key.js). */
    updateLayerColorKey(groupId, config) {
        const sources = new Set(this.getLayerGroupIds(groupId, config)
            .map(id => this._map.getLayer(id)?.source).filter(Boolean));
        sources.forEach(sourceId => setPixelEdits(this._map.getSource(sourceId), config));
    }

    /** Point an Earth Engine app layer's tiles at the app's output for the config's current params. */
    async updateGeeAppLayer(groupId, config) {
        const gee = await resolveGeeApp(config);
        this._map.getSource(`tms-${groupId}`)?.setTiles?.([gee.url]);
        return gee;
    }

    removeLayerGroup(groupId, config) {
        try {
            // Clear any refresh timers
            if (this._refreshTimers.has(groupId)) {
                clearInterval(this._refreshTimers.get(groupId));
                this._refreshTimers.delete(groupId);
            }

            // Remove from time-based layers tracking
            if (this._timeBasedLayers.has(groupId)) {
                this._timeBasedLayers.delete(groupId);
            }
            this._mosaicDateRanges.delete(groupId);
            this._mosaicRegisteredBbox.delete(groupId);
            clearTimeout(this._pcMosaicDebounceTimers?.get(groupId));
            this._pcMosaicDebounceTimers?.delete(groupId);

            switch (config.type) {
                case 'style':
                    return this._removeStyleLayer(groupId, config);
                case 'vector':
                    return this._removeVectorLayer(groupId, config);
                case 'tms':
                case 'gee-app':
                    return this._removeTMSLayer(groupId, config);
                case 'wmts':
                    return this._removeWMTSLayer(groupId, config);
                case 'wms':
                    return this._removeWMSLayer(groupId, config);
                case 'cog':
                    return this._removeCOGLayer(groupId, config);
                case 'geojson':
                    return this._removeGeoJSONLayer(groupId, config);
                case 'js':
                    if (this._overpassLoaders.has(groupId)) return this._removeOverpassLayer(groupId, config);
                    return this._removeGeoJSONLayer(groupId, config);
                case 'routes':
                    return this._removeGeoJSONLayer(groupId, config);
                case 'overpass':
                    return this._removeOverpassLayer(groupId, config);
                case 'arcgis':
                    return this._removeGeoJSONLayer(groupId, config);
                case 'csv':
                case 'sheet':
                    return this._removeCSVLayer(groupId, config);
                case 'img':
                    return this._removeImageLayer(groupId, config);
                case 'raster-style-layer':
                    return this._removeRasterStyleLayer(groupId, config);

                default:
                    return true; // No-op for unknown types
            }
        } catch (error) {
            console.error(`Error removing layer group ${groupId}:`, error);
            return false;
        }
    }

    /**
     * Update layer opacity
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @param {number} opacity - Opacity value (0-1)
     * @returns {boolean} - Success status
     */
    /**
     * Dim a layer group - to fully transparent, or to `level` of its opacity -
     * or restore it.
     *
     * Used for layer isolation instead of layout.visibility: a hidden layer makes
     * Mapbox GL release the tiles nothing visible needs any more and re-request
     * them when it comes back, which turns a hover isolation into repeated
     * tileset downloads. A transparent layer stays live and keeps its tiles.
     *
     * Restoring replays the exact paint values captured when the group was dimmed,
     * rather than writing a flat opacity back. Opacity here is routinely a
     * data-driven or zoom-interpolated expression (feature-state highlights,
     * zoom ramps), and writing a constant over it would silently flatten the
     * layer's styling for the rest of the session.
     */
    setLayerGroupDimmed(groupId, config, dimmed, level = 0) {
        if (dimmed) {
            // Already dimmed - re-recording now would snapshot the dimmed values;
            // only the level changes, the original values stay recorded
            if (this._dimSnapshots.has(groupId)) return this.updateLayerOpacity(groupId, config, level);

            const snapshot = [];
            this._opacityRecorder = snapshot;
            try {
                this.updateLayerOpacity(groupId, config, level);
            } finally {
                this._opacityRecorder = null;
            }
            this._dimSnapshots.set(groupId, snapshot);
            return true;
        }

        const snapshot = this._dimSnapshots.get(groupId);
        // Nothing recorded: the group was never dimmed through here, so fall back
        // to the ordinary "restore configured opacity" path.
        if (!snapshot) return this.updateLayerOpacity(groupId, config, 1);

        this._dimSnapshots.delete(groupId);
        snapshot.forEach(([layerId, prop, value]) => {
            if (this._map.getLayer(layerId)) {
                this._map.setPaintProperty(layerId, prop, value);
            }
        });
        return true;
    }

    /**
     * setPaintProperty for the opacity setters, capturing the value it replaces
     * whenever a dim snapshot is being recorded (see setLayerGroupDimmed).
     *
     * A number written over a feature-state expression is kept feature-state
     * dependent: Mapbox GL reuses the tile's data-driven paint binder on the
     * next feature-state change (a hover, a selection) before the tile is
     * rebuilt, and a constant there throws "this.expression.evaluate is not a
     * function" in the render loop.
     */
    _setOpacityPaint(layerId, prop, value) {
        const current = this._map.getPaintProperty(layerId, prop);
        if (this._opacityRecorder) {
            this._opacityRecorder.push([layerId, prop, current]);
        }
        if (typeof value === 'number' && Array.isArray(current) && JSON.stringify(current).includes('"feature-state"')) {
            value = ['case', ['boolean', ['feature-state', '_opacity'], false], value, value];
        }
        this._map.setPaintProperty(layerId, prop, value);
    }

    updateLayerOpacity(groupId, config, opacity) {
        try {
            switch (config.type) {
                case 'vector':
                    return this._updateVectorLayerOpacity(groupId, config, opacity);
                case 'tms':
                case 'gee-app':
                    return this._updateTMSLayerOpacity(groupId, config, opacity);
                case 'wmts':
                    return this._updateWMTSLayerOpacity(groupId, config, opacity);
                case 'wms':
                    return this._updateWMSLayerOpacity(groupId, config, opacity);
                case 'cog':
                    return this._updateCOGLayerOpacity(groupId, config, opacity);
                case 'geojson':
                    return this._updateGeoJSONLayerOpacity(groupId, config, opacity);
                case 'js':
                case 'routes':
                    return this._updateGeoJSONLayerOpacity(groupId, config, opacity);
                case 'overpass':
                case 'arcgis':
                    return this._updateGeoJSONLayerOpacity(groupId, config, opacity);
                case 'img':
                    return this._updateImageLayerOpacity(groupId, config, opacity);
                case 'raster-style-layer':
                    return this._updateRasterStyleLayerOpacity(groupId, config, opacity);
                default:
                    return false;
            }
        } catch (error) {
            console.error(`Error updating layer opacity ${groupId}:`, error);
            return false;
        }
    }

    // Style layer methods
    _createStyleLayer(groupId, config, visible) {
        if (!config.layers && config.url) {
            return this._toggleStyleImport(groupId, config, visible);
        }
        // Style layers are already in the map, just need to control visibility
        if (config.layers) {
            const styleLayers = this._map.getStyle().layers;
            let totalLayersProcessed = 0;

            config.layers.forEach(layer => {
                const layerIds = styleLayers
                    .filter(styleLayer => styleLayer['source-layer'] === layer.sourceLayer && !styleLayer.metadata?.groupId)
                    .map(styleLayer => styleLayer.id);

                if (layerIds.length === 0 && visible) {
                    // A `style` layer only toggles layers the base style already
                    // has. Nothing matched, so this toggle does nothing at all -
                    // the usual cause is an atlas on `"style": "blank"` (see
                    // docs/API.md) referencing layers only a full Mapbox style
                    // carries. Silent until now, which made it hard to explain.
                    console.warn(
                        `[MapboxAPI] Style layer "${groupId}" found no base-style layers with ` +
                        `source-layer "${layer.sourceLayer}" - nothing to show. ` +
                        `Style layers need a base style that defines them (map.style).`
                    );
                }

                layerIds.forEach(layerId => {
                    if (this._map.getLayer(layerId)) {
                        // When creating/showing a style layer, make sure visibility matches the expected state
                        this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
                        totalLayersProcessed++;
                    }
                });
            });

            return true;
        }
        return false;
    }

    _waitForStyleLoaded() {
        return new Promise(resolve => {
            const timer = setTimeout(finish, 15000);
            const check = () => { if (this._map.isStyleLoaded()) finish(); };
            function finish() {
                clearTimeout(timer);
                map.off('styledata', check);
                map.off('idle', check);
                resolve();
            }
            const map = this._map;
            map.on('styledata', check);
            map.on('idle', check);
            check();
        });
    }

    _toggleStyleImport(groupId, config, visible) {
        if (typeof this._map.addImport !== 'function') {
            console.warn(`[MapboxAPI] Style imports are not supported by this renderer: ${groupId}`);
            return false;
        }
        const hasImport = this._map.getStyle().imports?.some(i => i.id === groupId);
        if (visible && !hasImport) {
            this._map.addImport({ id: groupId, url: config.url });
            this._pendingImport = this._waitForStyleLoaded().finally(() => { this._pendingImport = null; });
        } else if (!visible && hasImport) {
            this._map.removeImport(groupId);
        }
        return true;
    }

    _updateStyleLayerVisibility(groupId, config, visible) {
        return this._createStyleLayer(groupId, config, visible);
    }

    _removeStyleLayer(groupId, config) {
        // Style layers are part of the base style, just hide them
        return this._updateStyleLayerVisibility(groupId, config, false);
    }

    // Vector layer methods
    async _createVectorLayer(groupId, config, visible) {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        }

        if (/\.pmtiles(\?|$)/.test(config.url)) await registerPMTilesProvider();

        const sourceId = this._acquireVectorSource(groupId, config);

        // The source may be shared with other groups, so "already built?" has to
        // ask about this group's own style layers rather than about the source.
        const alreadyBuilt = this._vectorLayerIds(groupId, config).some(id => this._map.getLayer(id));

        if (alreadyBuilt) {
            this._updateVectorLayerVisibility(groupId, config, visible);
        } else {
            await this._addVectorLayers(groupId, config, sourceId, visible);
        }

        return true;
    }

    /**
     * Every style layer id `_addVectorLayers` can mint for a group, across all
     * of its style variants. The canonical list - the four call sites that used
     * to spell it out inline all read it from here.
     */
    _vectorLayerIds(groupId, config) {
        const ids = [];
        this._getVariantPrefixes(config).forEach(prefix => {
            const suffix = this._getVariantSuffix(prefix);
            ids.push(
                `vector-layer-${groupId}${suffix}`,
                `vector-layer-${groupId}-outline${suffix}`,
                `vector-layer-${groupId}-circle${suffix}`,
                `vector-layer-${groupId}-text${suffix}`
            );
        });
        return ids;
    }

    /**
     * Identifies a vector source by what it actually fetches, so two layers that
     * would produce byte-identical tile requests can share one. An OSM atlas
     * routinely has a dozen layers (roads, paths, water, landuse, places, ...)
     * reading different `source-layer`s out of a single tileset; a source each
     * means the same tile is requested, decoded and held in memory a dozen times
     * over.
     *
     * The zoom range is part of the identity, not just the URL: it changes which
     * tiles get requested and how they overzoom.
     */
    _vectorSourceKey(config) {
        return `${config.url}|${config.minzoom || 0}|${config.maxzoom || 22}|${config.proxyUrl || ''}|${config.proxyReferer || ''}`;
    }

    /**
     * The `promoteId` a shared source should carry: the union of every
     * configured layer's `{sourceLayer: inspect.id}` entry for that source.
     *
     * It has to be settled when the source is created - `promoteId` can't be
     * changed afterwards - which is why this reads ahead over all of
     * `_orderedGroups` instead of accumulating as layers are switched on.
     *
     * Two layers claiming the same `source-layer` with different id properties
     * can't be reconciled; the conflicting `source-layer` is left out here and
     * `_acquireVectorSource` gives those layers their own source instead.
     */
    _collectSharedPromoteIds(key) {
        const promoteId = {};
        const conflicting = new Set();

        for (const group of this._orderedGroups || []) {
            if (!group || group.type !== 'vector' || !group.url) continue;
            if (this._vectorSourceKey(group) !== key) continue;

            const sourceLayer = group.sourceLayer;
            const idProperty = group.inspect?.id;
            if (!sourceLayer || !idProperty) continue;

            if (promoteId[sourceLayer] !== undefined && promoteId[sourceLayer] !== idProperty) {
                conflicting.add(sourceLayer);
                continue;
            }
            promoteId[sourceLayer] = idProperty;
        }

        conflicting.forEach(sourceLayer => delete promoteId[sourceLayer]);
        return { promoteId, conflicting };
    }

    _buildVectorSourceConfig(config, promoteId) {
        const sourceConfig = {
            type: 'vector',
            minzoom: config.minzoom || 0,
            maxzoom: config.maxzoom || 22
        };

        if (config.url.startsWith('mapbox://')) {
            sourceConfig.url = config.url;
        } else if (/\.pmtiles(\?|$)/.test(config.url)) {
            Object.assign(sourceConfig, pmtilesSourceUrl(config));
            delete sourceConfig.minzoom;
            delete sourceConfig.maxzoom;
            if (config.minzoom !== undefined) sourceConfig.minzoom = config.minzoom;
            if (config.maxzoom !== undefined) sourceConfig.maxzoom = config.maxzoom;
        } else if (config.proxyUrl) {
            const encodedTileUrl = encodeURIComponent(config.url)
                .replace(/%7Bz%7D/g, '{z}')
                .replace(/%7Bx%7D/g, '{x}')
                .replace(/%7By%7D/g, '{y}');
            let tileUrl = `${config.proxyUrl}?url=${encodedTileUrl}`;
            if (config.proxyReferer) {
                tileUrl += `&referer=${encodeURIComponent(config.proxyReferer)}`;
            }
            sourceConfig.tiles = [tileUrl];
        } else {
            sourceConfig.tiles = [config.url];
        }

        if (promoteId && Object.keys(promoteId).length > 0) {
            sourceConfig.promoteId = promoteId;
        }

        // Attribution is normally rendered from each layer's own config by
        // MapAttributionControl; this is only the fallback for an unmanaged
        // source, so the first consumer's is enough.
        if (config.attribution) {
            sourceConfig.attribution = config.attribution;
        }

        return sourceConfig;
    }

    /**
     * The map source a layer group renders from, for callers that can't derive
     * it from the group id any more - a group sharing a source renders from one
     * named after whichever group created it. See
     * MapFeatureStateManager._sourceIdFor.
     * @returns {string|undefined}
     */
    getSourceIdForGroup(groupId) {
        return this._vectorSourceByGroup.get(groupId);
    }

    /**
     * The source id this group should render from, creating the source if it
     * doesn't exist yet and joining an existing one when the tiles match.
     *
     * Recorded against the group id rather than on `config`: createLayerGroup
     * hands every loader a fresh copy of the config (ConfigManager
     * .applyDefaultMetadata), so anything written onto it here is invisible to
     * the removal path and to the state manager.
     */
    _acquireVectorSource(groupId, config) {
        const key = this._vectorSourceKey(config);
        let entry = this._sharedVectorSources.get(key);

        // A setStyle() wipes every source out from under this bookkeeping.
        if (entry && !this._map.getSource(entry.sourceId)) {
            this._sharedVectorSources.delete(key);
            entry = null;
        }

        if (entry) {
            const idProperty = config.inspect?.id;
            const shareable = !idProperty ||
                entry.promoteId[config.sourceLayer] === idProperty;

            if (shareable) {
                entry.consumers.add(groupId);
                this._vectorSourceByGroup.set(groupId, entry.sourceId);
                return entry.sourceId;
            }

            // Can't share: this layer needs a promoteId the shared source
            // doesn't carry, and promoteId is fixed at creation. Fall through
            // to a private source so feature identity stays correct.
            const privateId = `vector-${groupId}`;
            if (!this._map.getSource(privateId)) {
                this._map.addSource(privateId, this._buildVectorSourceConfig(
                    config,
                    { [config.sourceLayer]: idProperty }
                ));
            }
            this._vectorSourceByGroup.set(groupId, privateId);
            return privateId;
        }

        // First consumer names the source, so ids stay readable in the
        // inspector rather than becoming hashes.
        const sourceId = `vector-${groupId}`;
        const { promoteId } = this._collectSharedPromoteIds(key);

        if (!this._map.getSource(sourceId)) {
            this._map.addSource(sourceId, this._buildVectorSourceConfig(config, promoteId));
        }

        this._sharedVectorSources.set(key, { sourceId, consumers: new Set([groupId]), promoteId });
        this._vectorSourceByGroup.set(groupId, sourceId);
        return sourceId;
    }

    /**
     * Drop this group's claim on its vector source, removing the source only
     * once no other layer is still rendering from it.
     */
    _releaseVectorSource(groupId, config) {
        const key = this._vectorSourceKey(config);
        const entry = this._sharedVectorSources.get(key);
        const sourceId = this._vectorSourceByGroup.get(groupId) || `vector-${groupId}`;
        this._vectorSourceByGroup.delete(groupId);

        if (entry && entry.sourceId === sourceId) {
            entry.consumers.delete(groupId);
            if (entry.consumers.size > 0) return;
            this._sharedVectorSources.delete(key);
        }

        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }
    }

    async _addVectorLayers(groupId, config, sourceId, visible) {
        // Get default styles for checking what layer types should be created
        const defaultStyles = this._defaultStyles.vector || {};

        // Split the style object into one or more variants based on "prefix/prop" keys.
        // Each variant becomes its own set of map layers sharing the same source.
        const variants = this._parseStyleVariants(config.style);

        for (const variant of variants) {
            const variantStyle = variant.style;
            const variantSuffix = this._getVariantSuffix(variant.prefix);
            // Only the base variant gets defaults applied; secondary variants
            // are pure overlays driven by the properties the user supplied.
            const isBaseVariant = variant.prefix === '';

            // Check if user has explicitly defined any styles
            const userHasFillStyles = variantStyle['fill-color'] || variantStyle['fill-opacity'] || variantStyle['fill-pattern'];
            const userHasLineStyles = variantStyle['line-color'] || variantStyle['line-width'];
            const userHasTextStyles = variantStyle['text-field'];
            const userHasCircleStyles = variantStyle['circle-radius'] || variantStyle['circle-color'];
            const userHasFillExtrusionStyles =
                variantStyle['fill-extrusion-height'] !== undefined ||
                variantStyle['fill-extrusion-color'] !== undefined ||
                variantStyle['fill-extrusion-opacity'] !== undefined;

            // If user has line styles but no fill, don't apply default fill (circle properties are decorative, not indicative of fill intent)
            const userOnlyHasLineStyles = userHasLineStyles && !userHasFillStyles;

            // Check if fill layer should be created
            // If user only has line styles or fill-extrusion styles, don't create fill layer even if defaults exist
            const hasFillStyles = !userHasFillExtrusionStyles && (userHasFillStyles ||
                (isBaseVariant && !userOnlyHasLineStyles && defaultStyles.fill && (defaultStyles.fill['fill-color'] || defaultStyles.fill['fill-opacity'])));

            // Check if line layer should be created (user styles or defaults)
            const hasLineStyles = userHasLineStyles ||
                (isBaseVariant && defaultStyles.line && (defaultStyles.line['line-color'] || defaultStyles.line['line-width']));

            // Check if text layer should be created (user styles or defaults)
            const hasTextStyles = userHasTextStyles ||
                (isBaseVariant && defaultStyles.text && defaultStyles.text['text-field']);

            // Check if circle layer should be created (only if user explicitly defines circle properties)
            const hasCircleStyles = userHasCircleStyles;

            // Add fill-extrusion layer if extrusion properties are defined
            if (userHasFillExtrusionStyles) {
                const extrusionStyle = this._filterStyleForLayerType(variantStyle, 'fill-extrusion');

                const layerConfig = this._createLayerConfig({
                    id: `vector-layer-${groupId}${variantSuffix}`,
                    groupId: groupId,
                    type: 'fill-extrusion',
                    source: sourceId,
                    'source-layer': config.sourceLayer || 'default',
                    style: extrusionStyle,
                    filter: config.filter,
                    visible,
                    applyDefaults: isBaseVariant
                }, 'fill-extrusion');

                this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'fill', config, this._orderedGroups));
            }

            // Add fill layer
            if (hasFillStyles) {
                // Filter style to only include fill-related properties
                const fillStyle = this._filterStyleForLayerType(variantStyle, 'fill');

                const layerConfig = this._createLayerConfig({
                    id: `vector-layer-${groupId}${variantSuffix}`,
                    groupId: groupId,
                    type: 'fill',
                    source: sourceId,
                    'source-layer': config.sourceLayer || 'default',
                    style: fillStyle,
                    filter: config.filter,
                    visible,
                    applyDefaults: isBaseVariant
                }, 'fill');

                this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'fill', config, this._orderedGroups));
            }

            // Add line layer
            if (hasLineStyles) {
                // Filter style to only include line-related properties
                const lineStyle = this._filterStyleForLayerType(variantStyle, 'line');

                // Use feature-state for line-offset so hover/selection effects are instant
                // (base variant only — secondary variants should not impose interaction offsets)
                if (isBaseVariant && !lineStyle['line-offset']) {
                    lineStyle['line-offset'] = ['case',
                        ['boolean', ['feature-state', 'selected'], false], -1,
                        ['boolean', ['feature-state', 'hover'], false], 1,
                        0
                    ];
                }

                const layerConfig = this._createLayerConfig({
                    id: `vector-layer-${groupId}-outline${variantSuffix}`,
                    groupId: groupId,
                    type: 'line',
                    source: sourceId,
                    'source-layer': config.sourceLayer || 'default',
                    style: lineStyle,
                    filter: config.filter,
                    visible,
                    applyDefaults: isBaseVariant
                }, 'line');

                this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'line', config, this._orderedGroups));
            }

            // Add circle layer if circle properties are defined
            if (hasCircleStyles) {
                // Filter style to only include circle-related properties
                const circleStyle = this._filterStyleForLayerType(variantStyle, 'circle');

                const layerConfig = this._createLayerConfig({
                    id: `vector-layer-${groupId}-circle${variantSuffix}`,
                    groupId: groupId,
                    type: 'circle',
                    source: sourceId,
                    'source-layer': config.sourceLayer || 'default',
                    style: circleStyle,
                    filter: config.filter,
                    visible,
                    applyDefaults: isBaseVariant
                }, 'circle');

                this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'circle', config, this._orderedGroups));
            }

            // Add text layer
            if (hasTextStyles) {
                // Filter style to only include symbol/text-related properties
                let symbolStyle = this._filterStyleForLayerType(variantStyle, 'symbol');

                // Prepare custom icon images if present
                symbolStyle = await this._prepareSymbolLayerIcons(symbolStyle);

                const layerConfig = this._createLayerConfig({
                    id: `vector-layer-${groupId}-text${variantSuffix}`,
                    groupId: groupId,
                    type: 'symbol',
                    source: sourceId,
                    'source-layer': config.sourceLayer || 'default',
                    style: symbolStyle,
                    filter: config.filter,
                    visible,
                    applyDefaults: isBaseVariant
                }, 'symbol');

                this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'symbol', config, this._orderedGroups));
            }
        }
    }

    /**
     * Apply the TimeControl's selected "as of" date as a filter on a vector
     * layer's numeric `timeProperty` (epoch ms), hiding features captured/
     * first-seen after that date. Unlike `urlTimeParam`, this filters
     * client-side rather than re-requesting tiles from a time-aware server.
     */
    _updateVectorLayerTime(groupId, config, timeString) {
        const asOfMs = new Date(timeString).getTime();
        if (Number.isNaN(asOfMs)) return;

        const timeFilter = ['<=', ['get', config.timeProperty], asOfMs];
        const combinedFilter = config.filter ? ['all', config.filter, timeFilter] : timeFilter;

        this._getVariantPrefixes(config).forEach(prefix => {
            const suffix = this._getVariantSuffix(prefix);
            const layers = [
                `vector-layer-${groupId}${suffix}`,
                `vector-layer-${groupId}-outline${suffix}`,
                `vector-layer-${groupId}-circle${suffix}`,
                `vector-layer-${groupId}-text${suffix}`
            ];

            layers.forEach(layerId => {
                if (this._map.getLayer(layerId)) {
                    this._map.setFilter(layerId, combinedFilter);
                }
            });
        });
    }

    _updateVectorLayerVisibility(groupId, config, visible) {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        } else {
            this._stopBlinking(groupId, config);
        }

        this._getVariantPrefixes(config).forEach(prefix => {
            const suffix = this._getVariantSuffix(prefix);
            const layers = [
                `vector-layer-${groupId}${suffix}`,
                `vector-layer-${groupId}-outline${suffix}`,
                `vector-layer-${groupId}-circle${suffix}`,
                `vector-layer-${groupId}-text${suffix}`
            ];

            layers.forEach(layerId => {
                if (this._map.getLayer(layerId)) {
                    this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
                }
            });
        });

        return true;
    }

    _removeVectorLayer(groupId, config) {
        this._stopBlinking(groupId, config);

        this._vectorLayerIds(groupId, config).forEach(layerId => {
            if (this._map.getLayer(layerId)) {
                this._map.removeLayer(layerId);
            }
        });

        this._releaseVectorSource(groupId, config);

        return true;
    }

    _updateVectorLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        this._getVariantPrefixes(config).forEach(prefix => {
            const suffix = this._getVariantSuffix(prefix);
            const fillId = `vector-layer-${groupId}${suffix}`;
            const outlineId = `vector-layer-${groupId}-outline${suffix}`;
            const circleId = `vector-layer-${groupId}-circle${suffix}`;
            const textId = `vector-layer-${groupId}-text${suffix}`;

            const fillLayer = this._map.getLayer(fillId);
            if (fillLayer) {
                const fillOpacityProp = fillLayer.type === 'fill-extrusion' ? 'fill-extrusion-opacity' : 'fill-opacity';
                this._setOpacityPaint(fillId, fillOpacityProp, finalOpacity);
            }
            if (this._map.getLayer(outlineId)) {
                this._setOpacityPaint(outlineId, 'line-opacity', finalOpacity);
            }
            if (this._map.getLayer(circleId)) {
                this._setOpacityPaint(circleId, 'circle-opacity', finalOpacity);
                this._setOpacityPaint(circleId, 'circle-stroke-opacity', finalOpacity);
            }
            if (this._map.getLayer(textId)) {
                this._setOpacityPaint(textId, 'text-opacity', finalOpacity);
                this._setOpacityPaint(textId, 'icon-opacity', finalOpacity);
            }
        });
        return true;
    }

    // TMS layer methods
    _withBboxBounds(sourceConfig, config) {
        const bbox = MapUtils.parseBbox(config.bbox || config.bounds);
        if (!bbox) return sourceConfig;
        const [w, s, e, n] = bbox;
        const clamped = [Math.max(w, -180), Math.max(s, -85.051129), Math.min(e, 180), Math.min(n, 85.051129)];
        if (clamped[0] < clamped[2] && clamped[1] < clamped[3]) sourceConfig.bounds = clamped;
        return sourceConfig;
    }

    _createTMSLayer(groupId, layer, visible) {
        const config = withRendererOverrides(layer);
        const sourceId = `tms-${groupId}`;
        const layerId = `tms-layer-${groupId}`;

        if (!this._map.getSource(sourceId)) {
            const sourceConfig = {
                type: 'raster',
                tileSize: config.tileSize || 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22
            };

            if (config.scheme) {
                sourceConfig.scheme = config.scheme;
            }

            if (config.url.startsWith('mapbox://')) {
                sourceConfig.url = config.url;
            } else if (/\.pmtiles(\?|$)/.test(config.url)) {
                Object.assign(sourceConfig, pmtilesSourceUrl(config));
                delete sourceConfig.minzoom;
                delete sourceConfig.maxzoom;
                if (config.minzoom !== undefined) sourceConfig.minzoom = config.minzoom;
                if (config.maxzoom !== undefined) sourceConfig.maxzoom = config.maxzoom;
            } else {
                let tileUrl = config.url;

                // Wrap with proxy if configured
                if (config.proxyUrl) {
                    const encodedTileUrl = encodeURIComponent(tileUrl)
                        .replace(/%7Bz%7D/g, '{z}')
                        .replace(/%7Bx%7D/g, '{x}')
                        .replace(/%7By%7D/g, '{y}');
                    tileUrl = `${config.proxyUrl}?url=${encodedTileUrl}`;
                    if (config.proxyReferer) {
                        const encodedReferer = encodeURIComponent(config.proxyReferer);
                        tileUrl += `&referer=${encodedReferer}`;
                    }
                }

                sourceConfig.tiles = [tileUrl];
                this._withBboxBounds(sourceConfig, config);
            }

            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, withColorKey(sourceConfig, config));

            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'tms', null, config, this._orderedGroups));

            if (config.geojson && visible) {
                this._addSimpleStyleGeoJSONOverlay(groupId, config.geojson, visible);
            }
        } else {
            this._updateTMSLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    _updateTMSLayerVisibility(groupId, config, visible) {
        const layerId = `tms-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
        }

        if (config.geojson) {
            const geojsonSourceId = `geojson-overlay-${groupId}`;
            if (visible && !this._map.getSource(geojsonSourceId)) {
                this._addSimpleStyleGeoJSONOverlay(groupId, config.geojson, visible);
            } else {
                this._updateSimpleStyleGeoJSONOverlayVisibility(groupId, visible);
            }
        }

        return true;
    }

    _removeTMSLayer(groupId, config) {
        const sourceId = `tms-${groupId}`;
        const layerId = `tms-layer-${groupId}`;

        if (this._map.getLayer(layerId)) {
            this._map.removeLayer(layerId);
        }
        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }

        if (config.geojson) {
            this._removeSimpleStyleGeoJSONOverlay(groupId);
        }

        return true;
    }

    _updateTMSLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        const layerId = `tms-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._setOpacityPaint(layerId, 'raster-opacity', finalOpacity);
        }
        return true;
    }

    // COG (Cloud Optimized GeoTIFF) layer methods
    // Uses Mapbox GL JS 3.23+ TileProvider API + a geotiff.js-backed provider
    // module (js/cog-tile-provider.js) that resolves tiles via HTTP range requests.
    _createCOGLayer(groupId, config, visible) {
        if (typeof mapboxgl === 'undefined' || typeof mapboxgl.addTileProvider !== 'function') {
            console.warn(`COG layer "${config.id}" requires Mapbox GL JS 3.23+ TileProvider API`);
            return false;
        }
        registerCOGProvider();

        const sourceId = `cog-${groupId}`;
        const layerId = `cog-layer-${groupId}`;

        if (!this._map.getSource(sourceId)) {
            const sourceConfig = {
                type: 'raster',
                provider: 'cog',
                url: config.url,
                tileSize: config.tileSize || 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22,
            };

            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, sourceConfig);

            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'cog', null, config, this._orderedGroups));

            if (config.geojson && visible) {
                this._addSimpleStyleGeoJSONOverlay(groupId, config.geojson, visible);
            }
        } else {
            this._updateCOGLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    _updateCOGLayerVisibility(groupId, config, visible) {
        const layerId = `cog-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
        }

        if (config.geojson) {
            const geojsonSourceId = `geojson-overlay-${groupId}`;
            if (visible && !this._map.getSource(geojsonSourceId)) {
                this._addSimpleStyleGeoJSONOverlay(groupId, config.geojson, visible);
            } else {
                this._updateSimpleStyleGeoJSONOverlayVisibility(groupId, visible);
            }
        }

        return true;
    }

    _removeCOGLayer(groupId, config) {
        const sourceId = `cog-${groupId}`;
        const layerId = `cog-layer-${groupId}`;

        if (this._map.getLayer(layerId)) {
            this._map.removeLayer(layerId);
        }
        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }

        if (config.geojson) {
            this._removeSimpleStyleGeoJSONOverlay(groupId);
        }

        return true;
    }

    _updateCOGLayerOpacity(groupId, config, opacity) {
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        const layerId = `cog-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._setOpacityPaint(layerId, 'raster-opacity', finalOpacity);
        }
        return true;
    }

    _addSimpleStyleGeoJSONOverlay(groupId, geojson, visible) {
        const sourceId = `geojson-overlay-${groupId}`;

        if (this._map.getSource(sourceId)) {
            return;
        }

        this._map.addSource(sourceId, {
            type: 'geojson',
            data: geojson
        });

        const fillLayerId = `${sourceId}-fill`;
        const lineLayerId = `${sourceId}-line`;

        const fillLayerConfig = this._createLayerConfig({
            id: fillLayerId,
            groupId: groupId,
            type: 'fill',
            source: sourceId,
            style: {
                'fill-color': ['coalesce', ['get', 'fill'], '#ff6b6b'],
                'fill-opacity': ['coalesce', ['get', 'fill-opacity'], 0.1]
            },
            visible
        }, 'fill');

        const lineLayerConfig = this._createLayerConfig({
            id: lineLayerId,
            groupId: groupId,
            type: 'line',
            source: sourceId,
            style: {
                'line-color': ['coalesce', ['get', 'stroke'], '#ff6b6b'],
                'line-width': ['coalesce', ['get', 'stroke-width'], 2],
                'line-opacity': ['coalesce', ['get', 'stroke-opacity'], 0.8]
            },
            visible
        }, 'line');

        this._addLayerWithSlot(fillLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'fill', {}, this._orderedGroups));
        this._addLayerWithSlot(lineLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'line', {}, this._orderedGroups));
    }

    _updateSimpleStyleGeoJSONOverlayVisibility(groupId, visible) {
        const sourceId = `geojson-overlay-${groupId}`;
        const fillLayerId = `${sourceId}-fill`;
        const lineLayerId = `${sourceId}-line`;

        if (this._map.getLayer(fillLayerId)) {
            this._map.setLayoutProperty(fillLayerId, 'visibility', visible ? 'visible' : 'none');
        }
        if (this._map.getLayer(lineLayerId)) {
            this._map.setLayoutProperty(lineLayerId, 'visibility', visible ? 'visible' : 'none');
        }
    }

    _removeSimpleStyleGeoJSONOverlay(groupId) {
        const sourceId = `geojson-overlay-${groupId}`;
        const fillLayerId = `${sourceId}-fill`;
        const lineLayerId = `${sourceId}-line`;

        if (this._map.getLayer(lineLayerId)) {
            this._map.removeLayer(lineLayerId);
        }
        if (this._map.getLayer(fillLayerId)) {
            this._map.removeLayer(fillLayerId);
        }
        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }
    }

    // WMTS layer methods
    _createWMTSLayer(groupId, config, visible) {
        const sourceId = `wmts-${groupId}`;
        const layerId = `wmts-layer-${groupId}`;

        if (!this._map.getSource(sourceId)) {
            // Store current config for URL conversion
            this._currentConfig = config;

            // Convert WMTS URL to XYZ tile format for Mapbox GL JS
            const tileUrl = this._convertWMTSToXYZ(config.url);

            const sourceConfig = {
                type: 'raster',
                tileSize: config.tileSize || 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22
            };
            this._withBboxBounds(sourceConfig, config);

            sourceConfig.tiles = [tileUrl];

            // Add attribution if available
            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, withColorKey(sourceConfig, config));

            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'wmts', null, config, this._orderedGroups));

            // Add error handling for failed tile requests
            this._map.on('error', (e) => {
                if (e.sourceId === sourceId) {
                }
            });
        } else {
            this._updateWMTSLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    /**
     * Convert WMTS URL to XYZ tile URL format for Mapbox GL JS
     * @param {string} wmtsUrl - Original WMTS URL
     * @returns {string} - XYZ tile URL
     */
    _convertWMTSToXYZ(wmtsUrl) {
        let xyzUrl = wmtsUrl;

        // Replace WMTS tile matrix parameters with XYZ placeholders
        xyzUrl = xyzUrl.replace(/TileMatrix=\d+/gi, 'TileMatrix={z}');
        xyzUrl = xyzUrl.replace(/TileCol=\d+/gi, 'TileCol={x}');
        xyzUrl = xyzUrl.replace(/TileRow=\d+/gi, 'TileRow={y}');

        // NASA GIBS: Keep EPSG:4326 for better compatibility
        // GIBS doesn't natively store data in EPSG:3857, and many layers
        // are not available for on-the-fly reprojection to Web Mercator

        // For layers that support EPSG:3857, we can try conversion
        if (this._shouldConvertToWebMercator(wmtsUrl, this._currentConfig)) {
            // Convert EPSG:4326 to EPSG:3857 for Web Mercator projection
            xyzUrl = xyzUrl.replace(/epsg4326/gi, 'epsg3857');
            xyzUrl = xyzUrl.replace(/epsg:4326/gi, 'epsg:3857');

            // Update tilematrixset for Web Mercator projection
            if (xyzUrl.includes('tilematrixset=31.25m')) {
                xyzUrl = xyzUrl.replace(/tilematrixset=31\.25m/, 'tilematrixset=GoogleMapsCompatible_Level9');
            } else if (xyzUrl.includes('tilematrixset=15.625m')) {
                xyzUrl = xyzUrl.replace(/tilematrixset=15\.625m/, 'tilematrixset=GoogleMapsCompatible_Level9');
            } else if (!xyzUrl.includes('tilematrixset=GoogleMapsCompatible_Level')) {
                // Default to Level9 for unknown tilematrixsets in Web Mercator
                xyzUrl = xyzUrl.replace(/tilematrixset=[^&]+/, 'tilematrixset=GoogleMapsCompatible_Level9');
            }
        }

        return xyzUrl;
    }

    /**
     * Determine if a WMTS URL should be converted to Web Mercator (EPSG:3857)
     * @param {string} wmtsUrl - Original WMTS URL
     * @param {Object} config - Layer configuration that may override conversion
     * @returns {boolean} - True if conversion should be attempted
     */
    _shouldConvertToWebMercator(wmtsUrl, config = {}) {
        // Check if config explicitly forces projection conversion
        if (config.forceWebMercator === true) {
            return true;
        }
        if (config.forceWebMercator === false) {
            return false;
        }

        // Mapbox GL JS requires Web Mercator (EPSG:3857) tiles
        // So we must attempt conversion for all layers
        // Let individual layers fail gracefully if they don't support EPSG:3857
        return true;
    }

    _updateWMTSLayerVisibility(groupId, config, visible) {
        const layerId = `wmts-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
        }
        return true;
    }

    _removeWMTSLayer(groupId, config) {
        const sourceId = `wmts-${groupId}`;
        const layerId = `wmts-layer-${groupId}`;

        if (this._map.getLayer(layerId)) {
            this._map.removeLayer(layerId);
        }
        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }
        return true;
    }

    _updateWMTSLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        const layerId = `wmts-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._setOpacityPaint(layerId, 'raster-opacity', finalOpacity);
        }
        return true;
    }

    // WMS layer methods
    _createWMSLayer(groupId, config, visible) {
        const sourceId = `wms-${groupId}`;
        const layerId = `wms-layer-${groupId}`;

        if (!this._map.getSource(sourceId)) {
            // Convert WMS URL to tile format for Mapbox GL JS
            const tileUrl = this._convertWMSToTiles(config.url, config.tileSize, config.srs, config);

            const sourceConfig = {
                type: 'raster',
                tileSize: config.tileSize || 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22
            };
            this._withBboxBounds(sourceConfig, config);

            sourceConfig.tiles = [tileUrl];

            // Add attribution if available
            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, withColorKey(sourceConfig, config));

            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'wms', null, config, this._orderedGroups));

            // Add error handling for failed tile requests
            this._map.on('error', (e) => {
                if (e.sourceId === sourceId) {
                }
            });
        } else {
            this._updateWMSLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    /**
     * Convert WMS URL to tile URL format for Mapbox GL JS
     * @param {string} wmsUrl - Original WMS URL
     * @param {number} tileSize - Tile size (default 256)
     * @returns {string} - Tile URL
     */
    _convertWMSToTiles(wmsUrl, tileSize = 256, srs = null, config = {}) {
        // Parse the URL to extract base URL and existing parameters
        const urlParts = wmsUrl.split('?');
        const baseUrl = urlParts[0];
        const searchParams = new URLSearchParams(urlParts[1] || '');

        // Extract parameters (case-insensitive)
        const params = {};
        for (const [key, value] of searchParams.entries()) {
            params[key.toLowerCase()] = value;
        }

        // Determine the SRS/CRS to use
        const targetSrs = srs || params.srs || params.crs || 'EPSG:3857';

        // Determine WMS version
        const version = params.version || '1.1.1';
        const useCRS = version >= '1.3.0';

        // Choose the appropriate bbox placeholder based on SRS
        const bboxPlaceholder = targetSrs === 'EPSG:4326' ? '{bbox-epsg-4326}' : '{bbox-epsg-3857}';

        // Build parameter object with required values
        // TileCache expects parameters in a specific order for cache key generation
        const orderedParams = {
            'styles': params.styles || '',
            'bbox': bboxPlaceholder,
            'format': params.format || 'image/png',
            'service': params.service || 'WMS',
            'version': version,
            'request': params.request || 'GetMap',
            [useCRS ? 'crs' : 'srs']: targetSrs,
            'transparent': params.transparent || 'true',
            'width': tileSize.toString(),
            'height': tileSize.toString(),
            'layers': params.layers || ''
        };

        // Reconstruct URL with ordered parameters
        const paramString = Object.entries(orderedParams)
            .map(([key, value]) => `${key}=${value}`)
            .join('&');

        let tileUrl = `${baseUrl}?${paramString}`;

        // Wrap with proxy if configured
        if (config.proxyUrl) {
            const encodedWmsUrl = encodeURIComponent(tileUrl)
                .replace(/%7Bbbox-epsg-3857%7D/g, '{bbox-epsg-3857}')
                .replace(/%7Bbbox-epsg-4326%7D/g, '{bbox-epsg-4326}');
            const encodedReferer = config.proxyReferer ? encodeURIComponent(config.proxyReferer) : '';
            tileUrl = `${config.proxyUrl}?url=${encodedWmsUrl}`;
            if (config.proxyReferer) {
                tileUrl += `&referer=${encodedReferer}`;
            }
        }

        return tileUrl;
    }

    /**
     * Update WMS layer with new time-based URL
     */
    _updateWMSLayerTime(groupId, config, newUrl) {
        const sourceId = `wms-${groupId}`;
        const source = this._map.getSource(sourceId);

        if (source) {
            // Convert the new time-based URL to tile format
            const tileUrl = this._convertWMSToTiles(newUrl, config.tileSize, config.srs, config);

            // Remove and re-add source with new URL
            const layerId = `wms-layer-${groupId}`;
            if (this._map.getLayer(layerId)) {
                this._map.removeLayer(layerId);
            }
            this._map.removeSource(sourceId);

            // Add source with new URL
            const sourceConfig = {
                type: 'raster',
                tileSize: config.tileSize || 256,
                minzoom: config.minzoom || 0,
                maxzoom: config.maxzoom || 22,
                tiles: [tileUrl]
            };
            this._withBboxBounds(sourceConfig, config);

            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, withColorKey(sourceConfig, config));

            // Re-add layer
            const layerConfig = this._createLayerConfig({
                id: layerId,
                groupId: groupId,
                source: sourceId,
                style: {
                    ...(this._defaultStyles.raster || {}),
                    ...(config.style || {}),
                    'raster-opacity': config.style?.['raster-opacity'] || config.opacity || this._defaultStyles.raster?.['raster-opacity'] || 1
                },
                visible: true
            }, 'raster');

            this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'wms', null, config, this._orderedGroups));
        }
    }

    _updateWMSLayerVisibility(groupId, config, visible) {
        const layerId = `wms-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
        }
        return true;
    }

    _removeWMSLayer(groupId, config) {
        const sourceId = `wms-${groupId}`;
        const layerId = `wms-layer-${groupId}`;

        if (this._map.getLayer(layerId)) {
            this._map.removeLayer(layerId);
        }
        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }
        return true;
    }

    _updateWMSLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        const layerId = `wms-layer-${groupId}`;
        if (this._map.getLayer(layerId)) {
            this._setOpacityPaint(layerId, 'raster-opacity', finalOpacity);
        }
        return true;
    }

    // GeoJSON layer methods
    async _createGeoJSONLayer(groupId, config, visible) {
        const sourceId = `geojson-${groupId}`;

        // If explicitly requested to cluster by attribute, handle it separately
        if (config.clusterSeparateBy) {
            return this._createSegregatedGeoJSONLayer(groupId, config, visible);
        }

        if (!this._map.getSource(sourceId) && visible) {
            let dataSource;

            if (config.data) {
                dataSource = this._processGeoJSONData(config.data);
            } else if (config.geojson !== undefined) {
                // Support geojson property (can be null or a GeoJSON object)
                dataSource = config.geojson ? this._processGeoJSONData(config.geojson) : { type: 'FeatureCollection', features: [] };
            } else if (config.dataSource === 'localStorage') {
                // Retrieve GeoJSON from localStorage cache; fall back to URL if absent
                const storedData = await LayerConfigGenerator.retrieveGeoJSONData(config.id);
                if (storedData) {
                    dataSource = this._processGeoJSONData(storedData);
                } else if (config.url) {
                    if (KMLConverter.isKmlUrl(config.url)) {
                        try {
                            dataSource = await KMLConverter.fetchAndConvert(config.url);
                        } catch (error) {
                            console.error(`Error converting KML for ${groupId}:`, error);
                            return false;
                        }
                    } else {
                        dataSource = config.url;
                    }
                } else {
                    console.error(`GeoJSON data not found in localStorage and no URL fallback for ${groupId}`);
                    return false;
                }
            } else if (config.url) {
                if (KMLConverter.isKmlUrl(config.url)) {
                    try {
                        dataSource = await KMLConverter.fetchAndConvert(config.url);
                    } catch (error) {
                        console.error(`Error converting KML for ${groupId}:`, error);
                        return false;
                    }
                } else {
                    dataSource = config.url;
                }
            } else {
                console.error('GeoJSON layer missing data, geojson, and URL:', groupId);
                return false;
            }

            const sourceConfig = {
                type: 'geojson',
                data: dataSource
            };

            // Add clustering config if enabled
            if (config.clustered) {
                sourceConfig.cluster = true;
                sourceConfig.clusterMaxZoom = config.clusterMaxZoom || 14;
                sourceConfig.clusterRadius = config.clusterRadius || 50;
            }

            if (config.inspect?.id) {
                sourceConfig.promoteId = config.inspect.id;
            }

            // Add attribution if available
            if (config.attribution) {
                sourceConfig.attribution = config.attribution;
            }

            this._map.addSource(sourceId, sourceConfig);
            await this._addGeoJSONLayers(groupId, config, sourceId, visible);

            if (config.refresh && config.url) {
                this._setupGeoJSONRefresh(groupId, config);
            }
        } else {
            this._updateGeoJSONLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    _setupGeoJSONRefresh(groupId, config) {
        if (this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
        }

        const timer = setInterval(async () => {
            const sourceId = `geojson-${groupId}`;
            if (!this._map.getSource(sourceId)) {
                clearInterval(timer);
                this._refreshTimers.delete(groupId);
                return;
            }

            try {
                const response = await fetch(config.url);
                const data = await response.json();
                const geojson = this._processGeoJSONData(data);
                this._map.getSource(sourceId).setData(geojson);
            } catch (error) {
                console.error(`Error refreshing GeoJSON layer ${groupId}:`, error);
            }
        }, config.refresh);

        this._refreshTimers.set(groupId, timer);
    }

    // ArcGIS layer methods — pages through a FeatureServer/MapServer layer's
    // query endpoint (see ArcgisAPI.fetchAllFeatures), then renders the result
    // through the same pipeline as a `geojson` layer.
    _fetchArcgisData(config) {
        const key = JSON.stringify([config.url, config.where, config.outFields, config.orderBy, config.pageSize, config.maxFeatures]);
        let promise = this._arcgisDataCache.get(key);
        if (!promise) {
            promise = ArcgisAPI.fetchAllFeatures(config);
            promise.catch(() => this._arcgisDataCache.delete(key));
            this._arcgisDataCache.set(key, promise);
            if (this._arcgisDataCache.size > 5) {
                this._arcgisDataCache.delete(this._arcgisDataCache.keys().next().value);
            }
        }
        return promise;
    }

    async _createArcgisLayer(groupId, config, visible) {
        const sourceId = `geojson-${groupId}`;

        if (!this._map.getSource(sourceId) && visible) {
            let geojson;
            try {
                geojson = await this._fetchArcgisData(config);
            } catch (error) {
                console.error(`Error loading ArcGIS layer ${groupId}:`, error);
                return false;
            }

            return this._createGeoJSONLayer(groupId, { ...config, type: 'geojson', data: geojson, url: undefined }, visible);
        }

        return this._updateGeoJSONLayerVisibility(groupId, config, visible);
    }

    _updateArcgisLayerVisibility(groupId, config, visible) {
        if (visible && !this._map.getSource(`geojson-${groupId}`)) {
            return this._createArcgisLayer(groupId, config, visible);
        }
        return this._updateGeoJSONLayerVisibility(groupId, config, visible);
    }

    // JS layer methods
    // A `js` layer fetches data from `config.url` and hands it to an
    // atlas-defined function (config/{atlas}.js → `dataFunctions[id]`) that
    // gathers/paginates/transforms the response into GeoJSON. The resulting
    // GeoJSON is then rendered through the same pipeline as a `geojson` layer.
    // A data function with a `viewport` property (its loader options) is
    // fetched per map view instead, through the overpass layer's loader.
    async _createJsLayer(groupId, config, visible) {
        let fn;
        try {
            fn = await this._resolveJsDataFunction(config);
        } catch (error) {
            console.error(`Error loading data function for js layer ${groupId}:`, error);
            return false;
        }
        if (fn.viewport || config.viewport) {
            return this._createOverpassLayer(groupId, { ...fn.viewport, ...config }, visible);
        }

        const sourceId = `geojson-${groupId}`;

        if (!this._map.getSource(sourceId) && visible) {
            let geojson;
            try {
                geojson = await this._fetchJsLayerData(config);
            } catch (error) {
                console.error(`Error loading data for js layer ${groupId}:`, error);
                return false;
            }

            // Strip `url`/`refresh` so `_createGeoJSONLayer` doesn't also try to
            // treat config.url as a raw GeoJSON endpoint and set up its own timer;
            // this layer's own refresh (re-running the atlas dataFunction) is
            // scheduled separately below.
            const created = await this._createGeoJSONLayer(groupId, { ...config, type: 'geojson', data: geojson, url: undefined, refresh: undefined }, visible);

            if (created && config.refresh) {
                this._setupJsLayerRefresh(groupId, config);
            }

            return created;
        }

        return this._updateGeoJSONLayerVisibility(groupId, config, visible);
    }

    /**
     * A route network kept in a Google Sheet (js/route-sheet-layer.js): drawn
     * as a geojson layer in the route style once the sheet has been read and
     * its routes fetched.
     */
    async _createRoutesLayer(groupId, config, visible) {
        if (this._map.getSource(`geojson-${groupId}`) || !visible) return this._updateGeoJSONLayerVisibility(groupId, config, visible);
        const geojson = await routeSheets.load(groupId, config);
        return this._createGeoJSONLayer(groupId, {
            ...config,
            type: 'geojson',
            data: geojson,
            url: undefined,
            style: { ...ROUTE_STYLE, ...(config.style || {}) },
            inspect: config.inspect ?? { ...ROUTE_INSPECT }
        }, visible);
    }

    async _fetchJsLayerData(config, viewport = {}) {
        const fn = await this._resolveJsDataFunction(config);
        const result = await fn({ url: config.url, config, layerId: config.id, ...viewport });
        return this._processGeoJSONData(result);
    }

    async _resolveJsDataFunction(config) {
        const atlasName = config._sourceAtlas;
        // Prefer the unprefixed original id — layer-registry.js prefixes ids
        // like `goa-aqi` when a layer is pulled cross-atlas, but the atlas's
        // own config/{atlas}.js dataFunctions are keyed by the original id.
        const functionName = config.dataFunction || config._originalId || config.id;

        if (!atlasName || !functionName) {
            throw new Error(`js layer "${config.id}" is missing atlas context or an id/dataFunction to resolve its data function`);
        }

        const dataFunctions = await handlerLoader.loadDataFunctions(atlasName);
        const fn = dataFunctions[functionName];

        if (typeof fn !== 'function') {
            throw new Error(`No dataFunction "${functionName}" exported from config/${atlasName}.js`);
        }

        return fn;
    }

    _setupJsLayerRefresh(groupId, config) {
        if (this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
        }

        const timer = setInterval(async () => {
            const sourceId = `geojson-${groupId}`;
            if (!this._map.getSource(sourceId)) {
                clearInterval(timer);
                this._refreshTimers.delete(groupId);
                return;
            }

            try {
                const geojson = await this._fetchJsLayerData(config);
                this._map.getSource(sourceId).setData(geojson);
            } catch (error) {
                console.error(`Error refreshing js layer ${groupId}:`, error);
            }
        }, config.refresh);

        this._refreshTimers.set(groupId, timer);
    }

    async _createSegregatedGeoJSONLayer(groupId, config, visible) {
        // Fetch data first to process it
        let geojson;
        if (config.data) {
            geojson = this._processGeoJSONData(config.data);
        } else if (config.geojson !== undefined) {
            geojson = config.geojson ? this._processGeoJSONData(config.geojson) : { type: 'FeatureCollection', features: [] };
        } else if (config.dataSource === 'localStorage') {
            const storedData = await LayerConfigGenerator.retrieveGeoJSONData(config.id);
            if (storedData) {
                geojson = this._processGeoJSONData(storedData);
            } else if (config.url) {
                try {
                    if (KMLConverter.isKmlUrl(config.url)) {
                        geojson = await KMLConverter.fetchAndConvert(config.url);
                    } else {
                        const response = await fetch(config.url);
                        const data = await response.json();
                        geojson = this._processGeoJSONData(data);
                    }
                } catch (error) {
                    console.error(`Error loading data for segregated layer ${groupId}:`, error);
                    return false;
                }
            } else {
                console.error(`GeoJSON data not found in localStorage and no URL fallback for ${groupId}`);
                return false;
            }
        } else if (config.url) {
            try {
                if (KMLConverter.isKmlUrl(config.url)) {
                    geojson = await KMLConverter.fetchAndConvert(config.url);
                } else {
                    const response = await fetch(config.url);
                    const data = await response.json();
                    geojson = this._processGeoJSONData(data);
                }
            } catch (error) {
                console.error(`Error loading data for segregated layer ${groupId}:`, error);
                return false;
            }
        } else {
            return false;
        }

        // Store the sub-source IDs for management
        if (!this._layerCache.has(groupId)) {
            this._layerCache.set(groupId, { subSources: [] });
        }
        const cache = this._layerCache.get(groupId);

        // Group features by attribute
        const groups = {};
        geojson.features.forEach(feature => {
            const value = feature.properties[config.clusterSeparateBy] || 'other';
            // Sanitize value for ID
            const safeValue = String(value).replace(/[^a-zA-Z0-9-]/g, '_');

            if (!groups[safeValue]) {
                groups[safeValue] = {
                    features: [],
                    originalValue: value
                };
            }
            groups[safeValue].features.push(feature);
        });

        // Create a source and layers for each group
        for (const [safeValue, groupData] of Object.entries(groups)) {
            const subSourceId = `geojson-${groupId}-${safeValue}`;

            if (!this._map.getSource(subSourceId) && visible) {
                cache.subSources.push(subSourceId);

                const sourceConfig = {
                    type: 'geojson',
                    data: {
                        type: 'FeatureCollection',
                        features: groupData.features
                    },
                    cluster: true,
                    clusterMaxZoom: config.clusterMaxZoom || 14,
                    clusterRadius: config.clusterRadius || 50
                };

                if (config.inspect?.id) {
                    sourceConfig.promoteId = config.inspect.id;
                }

                if (config.attribution) {
                    sourceConfig.attribution = config.attribution;
                }

                this._map.addSource(subSourceId, sourceConfig);

                // Add layers for this sub-source
                // Pass specific cluster color if defined in a map, otherwise generate one or use default
                const subConfig = { ...config, clustered: true };

                // If clusterStyles map is provided, check for specific style
                if (config.clusterStyles && config.clusterStyles[groupData.originalValue]) {
                    subConfig.clusterColor = config.clusterStyles[groupData.originalValue].color;
                }
                // Don't auto-generate colors, let _addGeoJSONLayers use default step unless overridden

                await this._addGeoJSONLayers(groupId, subConfig, subSourceId, visible, safeValue);
            }
        }

        return true;
    }

    _processGeoJSONData(data) {
        if (data.type === 'FeatureCollection') {
            return data;
        } else if (data.type === 'Feature') {
            return { type: 'FeatureCollection', features: [data] };
        } else if (data.type && data.coordinates) {
            return {
                type: 'FeatureCollection',
                features: [{ type: 'Feature', geometry: data, properties: {} }]
            };
        }
        throw new Error('Invalid GeoJSON data format');
    }

    async _addGeoJSONLayers(groupId, config, sourceId, visible, suffix = '') {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        }

        const segregateSuffix = suffix ? `-${suffix}` : '';
        // Get default styles for checking what layer types should be created
        const defaultStyles = this._defaultStyles.vector || {};

        // Common filter for non-clustered points if clustering is enabled
        const unclusteredFilter = config.clustered ? ['!', ['has', 'point_count']] : null;

        // Split the style into variants based on "prefix/prop" keys so each prefix
        // becomes its own map layer set sharing this source.
        const variants = this._parseStyleVariants(config.style);

        for (const variant of variants) {
            const variantStyle = variant.style;
            const variantSuffix = this._getVariantSuffix(variant.prefix);
            const idSuffix = `${segregateSuffix}${variantSuffix}`;
            const isBaseVariant = variant.prefix === '';

            // A "filter" key in the style scopes that variant's layers to a
            // subset of the source, e.g. "waypoints/filter" restricting circles
            // to Point features. Without it a circle layer draws at every
            // vertex of a line too, and a symbol layer labels each of them -
            // which is what mixing geometry types in one FeatureCollection
            // (see search/route-geojson.js) would otherwise do.
            const variantFilter = variantStyle.filter;
            delete variantStyle.filter;
            const layerFilter = this._composeFilters(config.filter, unclusteredFilter, variantFilter);

            // Check if user has explicitly defined any styles
            const userHasFillStyles = variantStyle['fill-color'] || variantStyle['fill-opacity'] || variantStyle['fill-pattern'];
            const userHasLineStyles = variantStyle['line-color'] || variantStyle['line-width'];
            const userHasTextStyles = variantStyle['text-field'];
            const userHasCircleStyles = variantStyle['circle-radius'] || variantStyle['circle-color'];
            const userHasIconStyles = variantStyle['icon-image'];
            const userHasFillExtrusionStyles =
                variantStyle['fill-extrusion-height'] !== undefined ||
                variantStyle['fill-extrusion-color'] !== undefined ||
                variantStyle['fill-extrusion-opacity'] !== undefined;

            // If user has line styles but no fill, don't apply default fill (circle/icon properties are decorative, not indicative of fill intent)
            const userOnlyHasLineStyles = userHasLineStyles && !userHasFillStyles;

            // Check if fill layer should be created (user styles or defaults — defaults only for base variant)
            // If user only has line styles or fill-extrusion styles, don't create fill layer even if defaults exist
            const hasFillStyles = !userHasFillExtrusionStyles && (userHasFillStyles ||
                (isBaseVariant && !userOnlyHasLineStyles && defaultStyles.fill && (defaultStyles.fill['fill-color'] || defaultStyles.fill['fill-opacity'])));

            // Check if line layer should be created (user styles or defaults)
            const hasLineStyles = userHasLineStyles ||
                (isBaseVariant && defaultStyles.line && (defaultStyles.line['line-color'] || defaultStyles.line['line-width']));

            // Check if text layer should be created (user styles or defaults)
            const hasTextStyles = userHasTextStyles ||
                (isBaseVariant && defaultStyles.text && defaultStyles.text['text-field']);

            // Check if circle layer should be created (only if user explicitly defines circle properties)
            const hasCircleStyles = userHasCircleStyles;

            // Add fill-extrusion layer if extrusion properties are defined
            if (userHasFillExtrusionStyles) {
                const extrusionStyle = this._filterStyleForLayerType(variantStyle, 'fill-extrusion');

                const extrusionLayerConfig = this._createLayerConfig({
                    id: `${sourceId}-fill${idSuffix}`,
                    groupId: groupId,
                    type: 'fill-extrusion',
                    source: sourceId,
                    style: extrusionStyle,
                    visible,
                    applyDefaults: isBaseVariant,
                    ...(layerFilter && { filter: layerFilter })
                }, 'fill-extrusion');

                this._addLayerWithSlot(extrusionLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'fill', config, this._orderedGroups));
            }

            // Add fill layer
            if (hasFillStyles) {
                // Filter style to only include fill-related properties
                const fillStyle = this._filterStyleForLayerType(variantStyle, 'fill');

                const fillLayerConfig = this._createLayerConfig({
                    id: `${sourceId}-fill${idSuffix}`,
                    groupId: groupId,
                    type: 'fill',
                    source: sourceId,
                    style: fillStyle,
                    visible,
                    applyDefaults: isBaseVariant,
                    ...(layerFilter && { filter: layerFilter })
                }, 'fill');

                this._addLayerWithSlot(fillLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'fill', config, this._orderedGroups));
            }

            // Add line layer
            if (hasLineStyles) {
                // Filter style to only include line-related properties
                const lineStyle = this._filterStyleForLayerType(variantStyle, 'line');

                const lineLayerConfig = this._createLayerConfig({
                    id: `${sourceId}-line${idSuffix}`,
                    groupId: groupId,
                    type: 'line',
                    source: sourceId,
                    style: lineStyle,
                    visible,
                    applyDefaults: isBaseVariant,
                    ...(layerFilter && { filter: layerFilter })
                }, 'line');

                this._addLayerWithSlot(lineLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'line', config, this._orderedGroups));
            }

            // Add circle layer if circle properties are defined
            if (hasCircleStyles) {
                // Filter style to only include circle-related properties
                const circleStyle = this._filterStyleForLayerType(variantStyle, 'circle');

                const circleLayerConfig = this._createLayerConfig({
                    id: `${sourceId}-circle${idSuffix}`,
                    groupId: groupId,
                    type: 'circle',
                    source: sourceId,
                    style: circleStyle,
                    visible,
                    applyDefaults: isBaseVariant,
                    ...(layerFilter && { filter: layerFilter })
                }, 'circle');

                this._addLayerWithSlot(circleLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'circle', config, this._orderedGroups));
            }

            // Add text or icon layer if symbol properties are defined
            if (hasTextStyles || userHasIconStyles) {
                // Filter style to only include symbol/text-related properties
                let symbolStyle = this._filterStyleForLayerType(variantStyle, 'symbol');

                // Prepare custom icon images if present (handles both simple strings and expressions)
                symbolStyle = await this._prepareSymbolLayerIcons(symbolStyle);

                const symbolLayerConfig = this._createLayerConfig({
                    id: `${sourceId}-symbol${idSuffix}`,
                    groupId: groupId,
                    type: 'symbol',
                    source: sourceId,
                    style: symbolStyle,
                    visible,
                    applyDefaults: isBaseVariant,
                    ...(layerFilter && { filter: layerFilter })
                }, 'symbol');

                this._addLayerWithSlot(symbolLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'symbol', config, this._orderedGroups));
            }
        }

        // Restore idSuffix used below (for cluster layers) to the segregate suffix only —
        // cluster layers are not per-variant.
        const idSuffix = segregateSuffix;

        // Add cluster layers if enabled
        if (config.clustered) {
            // Cluster circles
            const clusterLayerConfig = this._createLayerConfig({
                id: `${sourceId}-clusters${idSuffix}`,
                groupId: groupId,
                type: 'circle',
                source: sourceId,
                filter: ['has', 'point_count'],
                style: {
                    'circle-color': config.clusterColor || [
                        'step',
                        ['get', 'point_count'],
                        '#51bbd6',
                        100,
                        '#f1f075',
                        750,
                        '#f28cb1'
                    ],
                    'circle-radius': [
                        'step',
                        ['get', 'point_count'],
                        20,
                        100,
                        30,
                        750,
                        40
                    ]
                },
                visible
            }, 'circle');

            this._addLayerWithSlot(clusterLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'circle', config, this._orderedGroups));

            // Cluster counts
            const clusterCountLayerConfig = this._createLayerConfig({
                id: `${sourceId}-cluster-count${idSuffix}`,
                groupId: groupId,
                type: 'symbol',
                source: sourceId,
                filter: ['has', 'point_count'],
                style: {
                    'text-field': '{point_count_abbreviated}',
                    'text-font': ['DIN Offc Pro Medium', 'Arial Unicode MS Bold'],
                    'text-size': 12
                },
                visible
            }, 'symbol');

            this._addLayerWithSlot(clusterCountLayerConfig, LayerOrderManager.getInsertPosition(this._map, 'vector', 'symbol', config, this._orderedGroups));
        }
    }

    _updateGeoJSONLayerVisibility(groupId, config, visible) {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        } else {
            this._stopBlinking(groupId, config);
        }

        const variantPrefixes = this._getVariantPrefixes(config);

        if (config.clusterSeparateBy) {
            const cache = this._layerCache.get(groupId);
            if (cache && cache.subSources) {
                cache.subSources.forEach(sourceId => {
                    const segregateSuffix = sourceId.replace(`geojson-${groupId}-`, '');
                    variantPrefixes.forEach(prefix => {
                        const variantSuffix = this._getVariantSuffix(prefix);
                        const idSuffix = `-${segregateSuffix}${variantSuffix}`;
                        const layers = [
                            `${sourceId}-fill${idSuffix}`,
                            `${sourceId}-line${idSuffix}`,
                            `${sourceId}-label${idSuffix}`,
                            `${sourceId}-symbol${idSuffix}`,
                            `${sourceId}-circle${idSuffix}`,
                            `${sourceId}-clusters${idSuffix}`,
                            `${sourceId}-cluster-count${idSuffix}`
                        ];
                        layers.forEach(layerId => {
                            if (this._map.getLayer(layerId)) {
                                this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
                            }
                        });
                    });
                });
            }
            return true;
        }

        const sourceId = `geojson-${groupId}`;
        variantPrefixes.forEach(prefix => {
            const variantSuffix = this._getVariantSuffix(prefix);
            const layers = [
                `${sourceId}-fill${variantSuffix}`,
                `${sourceId}-line${variantSuffix}`,
                `${sourceId}-label${variantSuffix}`,
                `${sourceId}-symbol${variantSuffix}`,
                `${sourceId}-circle${variantSuffix}`,
                `${sourceId}-clusters${variantSuffix}`,
                `${sourceId}-cluster-count${variantSuffix}`
            ];

            layers.forEach(layerId => {
                if (this._map.getLayer(layerId)) {
                    this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
                }
            });
        });

        if (visible && config.refresh && config.url && !this._refreshTimers.has(groupId)) {
            if (config.type === 'js') {
                this._setupJsLayerRefresh(groupId, config);
            } else {
                this._setupGeoJSONRefresh(groupId, config);
            }
        } else if (!visible && this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
            this._refreshTimers.delete(groupId);
        }

        return true;
    }

    _removeGeoJSONLayer(groupId, config) {
        this._stopBlinking(groupId, config);

        if (this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
            this._refreshTimers.delete(groupId);
        }

        const variantPrefixes = this._getVariantPrefixes(config);

        if (config.clusterSeparateBy) {
            const cache = this._layerCache.get(groupId);
            if (cache && cache.subSources) {
                cache.subSources.forEach(sourceId => {
                    const segregateSuffix = sourceId.replace(`geojson-${groupId}-`, '');
                    variantPrefixes.forEach(prefix => {
                        const variantSuffix = this._getVariantSuffix(prefix);
                        const idSuffix = `-${segregateSuffix}${variantSuffix}`;
                        const layers = [
                            `${sourceId}-fill${idSuffix}`,
                            `${sourceId}-line${idSuffix}`,
                            `${sourceId}-label${idSuffix}`,
                            `${sourceId}-symbol${idSuffix}`,
                            `${sourceId}-circle${idSuffix}`,
                            `${sourceId}-clusters${idSuffix}`,
                            `${sourceId}-cluster-count${idSuffix}`
                        ];
                        layers.forEach(layerId => {
                            if (this._map.getLayer(layerId)) {
                                this._map.removeLayer(layerId);
                            }
                        });
                    });
                    if (this._map.getSource(sourceId)) {
                        this._map.removeSource(sourceId);
                    }
                });

                // Clear cache for this group
                cache.subSources = [];
            }
            return true;
        }

        const sourceId = `geojson-${groupId}`;
        variantPrefixes.forEach(prefix => {
            const variantSuffix = this._getVariantSuffix(prefix);
            const layers = [
                `${sourceId}-fill${variantSuffix}`,
                `${sourceId}-line${variantSuffix}`,
                `${sourceId}-label${variantSuffix}`,
                `${sourceId}-symbol${variantSuffix}`,
                `${sourceId}-circle${variantSuffix}`,
                `${sourceId}-clusters${variantSuffix}`,
                `${sourceId}-cluster-count${variantSuffix}`
            ];

            layers.forEach(layerId => {
                if (this._map.getLayer(layerId)) {
                    this._map.removeLayer(layerId);
                }
            });
        });

        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }

        return true;
    }

    _updateGeoJSONLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        const variantPrefixes = this._getVariantPrefixes(config);
        const setOp = (layer, prop, val) => {
            if (this._map.getLayer(layer)) this._setOpacityPaint(layer, prop, val);
        };

        if (config.clusterSeparateBy) {
            const cache = this._layerCache.get(groupId);
            if (cache && cache.subSources) {
                cache.subSources.forEach(sourceId => {
                    const segregateSuffix = sourceId.replace(`geojson-${groupId}-`, '');
                    variantPrefixes.forEach(prefix => {
                        const variantSuffix = this._getVariantSuffix(prefix);
                        const idSuffix = `-${segregateSuffix}${variantSuffix}`;
                        setOp(`${sourceId}-fill${idSuffix}`, 'fill-opacity', finalOpacity * 0.5);
                        setOp(`${sourceId}-line${idSuffix}`, 'line-opacity', finalOpacity);
                        setOp(`${sourceId}-label${idSuffix}`, 'text-opacity', finalOpacity);
                        setOp(`${sourceId}-symbol${idSuffix}`, 'icon-opacity', finalOpacity);
                        setOp(`${sourceId}-symbol${idSuffix}`, 'text-opacity', finalOpacity);
                        setOp(`${sourceId}-circle${idSuffix}`, 'circle-opacity', finalOpacity);
                        setOp(`${sourceId}-clusters${idSuffix}`, 'circle-opacity', finalOpacity);
                        setOp(`${sourceId}-cluster-count${idSuffix}`, 'text-opacity', finalOpacity);
                    });
                });
            }
            return true;
        }

        const sourceId = `geojson-${groupId}`;
        variantPrefixes.forEach(prefix => {
            const variantSuffix = this._getVariantSuffix(prefix);
            const fillId = `${sourceId}-fill${variantSuffix}`;
            const lineId = `${sourceId}-line${variantSuffix}`;
            const labelId = `${sourceId}-label${variantSuffix}`;
            const symbolId = `${sourceId}-symbol${variantSuffix}`;
            const circleId = `${sourceId}-circle${variantSuffix}`;
            const clustersId = `${sourceId}-clusters${variantSuffix}`;
            const clusterCountId = `${sourceId}-cluster-count${variantSuffix}`;

            const fillLayer = this._map.getLayer(fillId);
            if (fillLayer) {
                if (fillLayer.type === 'fill-extrusion') {
                    this._setOpacityPaint(fillId, 'fill-extrusion-opacity', finalOpacity);
                } else {
                    this._setOpacityPaint(fillId, 'fill-opacity', finalOpacity * 0.5);
                }
            }
            setOp(lineId, 'line-opacity', finalOpacity);
            setOp(labelId, 'text-opacity', finalOpacity);
            if (this._map.getLayer(symbolId)) {
                this._setOpacityPaint(symbolId, 'icon-opacity', finalOpacity);
                this._setOpacityPaint(symbolId, 'text-opacity', finalOpacity);
            }
            setOp(circleId, 'circle-opacity', finalOpacity);
            setOp(clustersId, 'circle-opacity', finalOpacity);
            setOp(clusterCountId, 'text-opacity', finalOpacity);
        });

        return true;
    }

    // Overpass layer methods — delegate rendering to the GeoJSON pipeline,
    // own only the OverpassLoader lifecycle.
    async _createOverpassLayer(groupId, config, visible) {
        const sourceId = `geojson-${groupId}`;

        // `feature.id` is the canonical "type/id" OSM ref (see OverpassLoader),
        // so it's always a reliable feature identifier — default inspect.id to
        // it, same as OSMApi.createConfig does for the "osm()" dynamic layer.
        if (config.type === 'overpass') config.inspect = { id: 'id', ...config.inspect };

        if (!this._map.getSource(sourceId) && visible) {
            this._map.addSource(sourceId, {
                type: 'geojson',
                data: { type: 'FeatureCollection', features: [] },
                // Same promoteId rule the geojson/csv sources use, so
                // setFeatureState targets features by their inspect id rather
                // than relying on osmtogeojson happening to mirror the OSM ref
                // into both `feature.id` and `properties.id`.
                ...(config.inspect?.id ? { promoteId: config.inspect.id } : {}),
                ...(config.attribution ? { attribution: config.attribution } : {})
            });
            // Paint layers (fill/line/circle) are created lazily on the first
            // batch of data — see _startOverpassLoader's onData handler —
            // since which of them are relevant depends on the geometry types
            // actually returned by the query, unknown before the first fetch.
        } else if (this._map.getSource(sourceId)) {
            this._updateGeoJSONLayerVisibility(groupId, config, visible);
        }

        this._startOverpassLoader(groupId, config, visible);
        return true;
    }

    _updateOverpassLayerVisibility(groupId, config, visible) {
        const sourceId = `geojson-${groupId}`;

        if (visible && !this._map.getSource(sourceId)) {
            return this._createOverpassLayer(groupId, config, visible);
        }

        this._updateGeoJSONLayerVisibility(groupId, config, visible);
        this._startOverpassLoader(groupId, config, visible);
        return true;
    }

    _removeOverpassLayer(groupId, config) {
        const loader = this._overpassLoaders.get(groupId);
        if (loader) {
            // Keep the fetched features around rather than dropping them with
            // the loader: the creator tears this layer down and rebuilds it on
            // every style tweak, and re-querying Overpass for data we already
            // have is both slow and rude to a free API.
            this._overpassCaches.delete(groupId);
            this._overpassCaches.set(groupId, loader.getCache());
            if (this._overpassCaches.size > OVERPASS_CACHE_LIMIT) {
                this._overpassCaches.delete(this._overpassCaches.keys().next().value);
            }
            loader.destroy();
            this._overpassLoaders.delete(groupId);
        }
        this._overpassPaintSignatures.delete(groupId);
        this._overpassConfigs.delete(groupId);
        MapContextMessagesControl.close(this._overpassZoomGateMessageId(groupId));
        return this._removeGeoJSONLayer(groupId, config);
    }

    _startOverpassLoader(groupId, config, visible) {
        let loader = this._overpassLoaders.get(groupId);
        this._overpassConfigs.set(groupId, config);

        if (!visible) {
            if (loader) loader.stop();
            return;
        }

        if (!loader) {
            const sourceId = `geojson-${groupId}`;
            loader = new OverpassLoader({
                map: this._map,
                groupId,
                config,
                fetchFeatures: config.type === 'js'
                    ? async (bbox, signal, zoom) => (await this._fetchJsLayerData(config, { bbox, signal, zoom })).features
                    : undefined,
                onData: (geojson, style) => {
                    const source = this._map.getSource(sourceId);
                    if (!source) return;
                    source.setData(geojson);

                    // Which paint layers a query needs - and the style they get
                    // built with - depends on the geometry it actually returned:
                    // OSMApi.mergeStyleForGeometryTypes drops every fill-* key
                    // when no polygon is present, every circle-* key when no
                    // point is. So an empty batch is not something to build
                    // from at all, and a batch whose geometry mix differs from
                    // the one already on the map has to rebuild - otherwise the
                    // first batch latches the layer into a style missing the
                    // config's own colours (polygons stuck on the bare
                    // _defaults.json white) for the rest of the session.
                    if (!geojson.features?.length) return;

                    const signature = this._overpassGeometrySignature(geojson);
                    if (this._overpassPaintSignatures.get(groupId) === signature) return;
                    if (this._overpassPaintSignatures.has(groupId)) {
                        this._removeLayersForSource(sourceId);
                    }
                    this._overpassPaintSignatures.set(groupId, signature);
                    this._addGeoJSONLayers(groupId, { ...config, style }, sourceId, visible);
                },
                onZoomGate: (belowMinZoom) => this._handleOverpassZoomGate(groupId, config, belowMinZoom)
            });
            this._overpassLoaders.set(groupId, loader);
            loader.restore(this._overpassCaches.get(groupId));
        }
        loader.start();
    }

    // Which of point/line/polygon a batch contains, as a comparable key -
    // the only thing that decides which paint layers an overpass layer needs.
    _overpassGeometrySignature(geojson) {
        const { hasPoint, hasLine, hasPolygon } = OSMApi.detectGeometryTypes(geojson);
        return `${hasPoint ? 'P' : '-'}${hasLine ? 'L' : '-'}${hasPolygon ? 'A' : '-'}`;
    }

    // Drops every style layer drawing from a source, leaving the source itself
    // in place - used to rebuild an overpass layer's paint without touching its
    // loaded data.
    _removeLayersForSource(sourceId) {
        const style = this._map.getStyle();
        (style?.layers || [])
            .filter(layer => layer.source === sourceId)
            .forEach(layer => {
                if (this._map.getLayer(layer.id)) this._map.removeLayer(layer.id);
            });
    }

    _overpassZoomGateMessageId(groupId) {
        return `overpass-zoom-gate-${groupId}`;
    }

    // Shared markup for the zoom-gate message so the idle "Refresh Data" /
    // "Zoom In" links and the in-flight spinner (refreshOverpassLayer) stay in
    // sync.
    _overpassZoomGateMessageHtml(groupId, config, { loading = false } = {}) {
        const title = GeoUtils.escapeXml(config.title || groupId);
        if (loading) {
            return `${title} &middot; Loading ${LOADING_ICON_HTML}`;
        }
        const jsEscapedGroupId = groupId.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
        const api = 'window.layerControl?._mapboxAPI';
        const refresh = `<button type="button" class="map-context-message__action" onclick="${api}?.refreshOverpassLayer('${jsEscapedGroupId}')">Refresh Data</button>`;
        const zoomIn = `<button type="button" class="map-context-message__action" onclick="${api}?.zoomToOverpassMinZoom('${jsEscapedGroupId}')">Zoom In</button>`;
        return `${title}: ${refresh} or ${zoomIn} to auto refresh`;
    }

    zoomToOverpassMinZoom(groupId) {
        const config = this._overpassConfigs.get(groupId) || {};
        const current = this._map.getZoom();
        const target = config.minzoom != null ? Math.max(config.minzoom, current) : current + 2;
        this._map.easeTo({ zoom: target });
    }

    // Below the layer's minzoom, OverpassLoader stops auto-refreshing (to
    // avoid huge queries) - surface that as a dismissible message with a
    // manual refresh link rather than silently doing nothing.
    _handleOverpassZoomGate(groupId, config, belowMinZoom) {
        const messageId = this._overpassZoomGateMessageId(groupId);
        if (!belowMinZoom) {
            MapContextMessagesControl.close(messageId);
            return;
        }
        MapContextMessagesControl.show(
            this._overpassZoomGateMessageHtml(groupId, config),
            { id: messageId, duration: 0 }
        );
    }

    // Makes an Overpass layer load the current viewport, bypassing the minzoom
    // gate - used by the zoom-gate message's "Refresh Data" link, and by the
    // creator's live preview. `ignoreCache: false` skips the call entirely when
    // the viewport is already covered, so a style tweak reuses what's loaded.
    // Swaps the link for a spinner while in flight, then closes the message
    // once a response (success or error) comes back.
    refreshOverpassLayer(groupId, { ignoreCache = true } = {}) {
        const loader = this._overpassLoaders.get(groupId);
        if (!loader) return;
        if (!ignoreCache && !loader.needsFetch()) return;

        const config = this._overpassConfigs.get(groupId) || {};
        const messageId = this._overpassZoomGateMessageId(groupId);
        MapContextMessagesControl.show(
            this._overpassZoomGateMessageHtml(groupId, config, { loading: true }),
            { id: messageId, duration: 0 }
        );

        loader.refreshNow({ ignoreCache }).then(() => {
            MapContextMessagesControl.close(messageId);
        });
    }

    /**
     * Update GeoJSON layer data dynamically
     * @param {string} groupId - Layer group identifier
     * @param {Object} geojsonData - New GeoJSON data
     * @returns {boolean} - Success status
     */
    updateGeoJSONLayerData(groupId, geojsonData) {
        const sourceId = `geojson-${groupId}`;

        const source = this._map.getSource(sourceId);

        if (!source) {
            console.warn(`[MapboxAPI] Source ${sourceId} not found. Available sources:`, Object.keys(this._map.getStyle().sources));
            return false;
        }

        const processedData = geojsonData ? this._processGeoJSONData(geojsonData) : { type: 'FeatureCollection', features: [] };

        source.setData(processedData);

        return true;
    }

    async refreshLayerNow(groupId, config) {
        if (!config?.url) return false;
        try {
            if (config.type === 'geojson') {
                const sourceId = `geojson-${groupId}`;
                if (!this._map.getSource(sourceId)) return false;
                const response = await fetch(config.url);
                const data = await response.json();
                this._map.getSource(sourceId).setData(this._processGeoJSONData(data));
            } else if (config.type === 'js') {
                const sourceId = `geojson-${groupId}`;
                if (!this._map.getSource(sourceId)) return false;
                const geojson = await this._fetchJsLayerData(config);
                this._map.getSource(sourceId).setData(geojson);
            } else if (config.type === 'csv') {
                const sourceId = `csv-${groupId}`;
                if (!this._map.getSource(sourceId)) return false;
                const response = await fetch(config.url);
                const csvText = await response.text();
                this._map.getSource(sourceId).setData(this._processCSVData(csvText, config.csvParser));
            } else if (config.type === 'sheet') {
                const sourceId = `csv-${groupId}`;
                if (!this._map.getSource(sourceId)) return false;
                const geojson = await this._fetchSheetGeoJSON(config);
                this._map.getSource(sourceId).setData(geojson);
            }
            return true;
        } catch (error) {
            console.error(`Error refreshing layer ${groupId}:`, error);
            return false;
        }
    }

    // CSV layer methods
    async _createCSVLayer(groupId, config, visible) {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        }

        const sourceId = `csv-${groupId}`;

        if (!this._map.getSource(sourceId) && visible) {
            try {
                let geojson;

                if (config.data) {
                    geojson = this._processCSVData(config.data, config.csvParser);
                } else if (config.dataSource === 'localStorage') {
                    const storedData = await LayerConfigGenerator.retrieveGeoJSONData(config.id);
                    if (storedData) {
                        geojson = this._processGeoJSONData(storedData);
                    } else if (config.url) {
                        geojson = await this._fetchCSVGeoJSON(config);
                    } else {
                        console.error('CSV layer cache miss and no URL fallback:', groupId);
                        return false;
                    }
                } else if (config.url) {
                    geojson = await this._consumePrefetchedGeoJSON(config.url, () => this._fetchCSVGeoJSON(config));
                } else {
                    console.error('CSV layer missing both data and URL:', groupId);
                    return false;
                }

                const sourceConfig = {
                    type: 'geojson',
                    data: geojson
                };

                if (config.inspect?.id) {
                    sourceConfig.promoteId = config.inspect.id;
                }

                if (config.attribution) {
                    sourceConfig.attribution = config.attribution;
                }

                this._map.addSource(sourceId, sourceConfig);

                // Use the same layer creation logic as GeoJSON to support all layer types
                await this._addGeoJSONLayers(groupId, config, sourceId, visible);

                // Set up refresh if specified
                if (config.refresh && config.url) {
                    this._setupCSVRefresh(groupId, config);
                }
            } catch (error) {
                console.error(`Error loading CSV layer '${groupId}':`, error);
                return false;
            }
        } else {
            this._updateCSVLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    _processCSVData(data, csvParser) {
        let rows;
        if (Array.isArray(data)) {
            rows = data;
        } else if (typeof data === 'string') {
            rows = csvParser ? csvParser(data) : DataUtils.parseCSV(data);
        } else {
            throw new Error('Invalid CSV data format');
        }
        return GeoUtils.rowsToGeoJSON(rows);
    }

    async _fetchCSVGeoJSON(config) {
        const response = await fetch(config.url);
        const csvText = await response.text();
        return this._processCSVData(csvText, config.csvParser);
    }

    /**
     * Kick off (fire-and-forget) the network fetch for a sheet/csv layer's
     * remote data ahead of when createLayerGroup would normally reach it in
     * the sequential per-layer add loop (map-layer-controls.js's
     * _initializeAllLayers) — so a slow layer (e.g. a multi-tab Google Sheet)
     * starts loading in parallel with faster layers ahead of it in that
     * sequence, instead of only starting once the loop reaches it.
     * _consumePrefetchedGeoJSON picks up whatever this started (whether
     * still in flight or already resolved) instead of re-fetching.
     */
    prefetchLayerData(config) {
        if (!config?.url || config.data || config.dataSource === 'localStorage') return;
        if (config.type === 'sheet') {
            this._getOrFetchGeoJSON(config.url, () => this._fetchSheetGeoJSON(config)).catch(() => { });
        } else if (config.type === 'csv') {
            this._getOrFetchGeoJSON(config.url, () => this._fetchCSVGeoJSON(config)).catch(() => { });
        }
    }

    _getOrFetchGeoJSON(url, fetcher) {
        if (!this._layerDataPrefetch.has(url)) {
            const promise = fetcher().catch(error => {
                // Don't poison the cache with a rejected promise - let whatever
                // consumes it next (the real creation call, if this was only a
                // speculative prefetch) retry cleanly instead of inheriting the error.
                this._layerDataPrefetch.delete(url);
                throw error;
            });
            this._layerDataPrefetch.set(url, promise);
        }
        return this._layerDataPrefetch.get(url);
    }

    /**
     * Used by the actual layer-creation methods (unlike prefetchLayerData,
     * which only speculatively starts the fetch): reuses a matching in-flight
     * or resolved prefetch if one exists, then evicts it so a later
     * toggle-off/toggle-on of the same layer fetches fresh data again rather
     * than reusing this one indefinitely.
     */
    async _consumePrefetchedGeoJSON(url, fetcher) {
        try {
            return await this._getOrFetchGeoJSON(url, fetcher);
        } finally {
            this._layerDataPrefetch.delete(url);
        }
    }

    // Sheet layer methods — a "sheet" layer is a `csv` layer whose data comes
    // from every tab of a Google Sheet merged together, instead of a single
    // tab's export URL. It reuses the exact same source/layer plumbing as
    // `csv` (`csv-${groupId}`) — only how the GeoJSON is fetched differs.
    async _createSheetLayer(groupId, config, visible) {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        }

        const sourceId = `csv-${groupId}`;

        if (!this._map.getSource(sourceId) && visible) {
            try {
                if (!config.url) {
                    console.error('Sheet layer missing URL:', groupId);
                    return false;
                }

                const geojson = await this._consumePrefetchedGeoJSON(config.url, () => this._fetchSheetGeoJSON(config));

                const sourceConfig = {
                    type: 'geojson',
                    data: geojson
                };

                if (config.inspect?.id) {
                    sourceConfig.promoteId = config.inspect.id;
                }

                if (config.attribution) {
                    sourceConfig.attribution = config.attribution;
                }

                this._map.addSource(sourceId, sourceConfig);

                // Use the same layer creation logic as GeoJSON/CSV to support all layer types
                await this._addGeoJSONLayers(groupId, config, sourceId, visible);

                if (config.refresh) {
                    this._setupSheetRefresh(groupId, config);
                }
            } catch (error) {
                console.error(`Error loading sheet layer '${groupId}':`, error);
                return false;
            }
        } else {
            this._updateCSVLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    // Fetches every tab of config.url's spreadsheet and merges them into one
    // GeoJSON FeatureCollection (see js/google-sheets-api.js — Google's CSV
    // export only ever returns a single tab, so this is N fetches, not one).
    async _fetchSheetGeoJSON(config) {
        const rows = await GoogleSheetsAPI.fetchAllRowsFromUrl(config.url);
        return GeoUtils.rowsToGeoJSON(rows);
    }

    _setupSheetRefresh(groupId, config) {
        if (this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
        }

        const timer = setInterval(async () => {
            const sourceId = `csv-${groupId}`;
            if (!this._map.getSource(sourceId)) {
                clearInterval(timer);
                this._refreshTimers.delete(groupId);
                return;
            }

            try {
                const geojson = await this._fetchSheetGeoJSON(config);
                this._map.getSource(sourceId).setData(geojson);
            } catch (error) {
                console.error('Error refreshing sheet layer:', error);
            }
        }, config.refresh);

        this._refreshTimers.set(groupId, timer);
    }

    _setupCSVRefresh(groupId, config) {
        if (this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
        }

        const timer = setInterval(async () => {
            const sourceId = `csv-${groupId}`;
            if (!this._map.getSource(sourceId)) {
                clearInterval(timer);
                this._refreshTimers.delete(groupId);
                return;
            }

            try {
                const response = await fetch(config.url);
                const csvText = await response.text();
                const geojson = this._processCSVData(csvText, config.csvParser);
                this._map.getSource(sourceId).setData(geojson);
            } catch (error) {
                console.error('Error refreshing CSV layer:', error);
            }
        }, config.refresh);

        this._refreshTimers.set(groupId, timer);
    }

    _updateCSVLayerVisibility(groupId, config, visible) {
        if (visible && config.blink) {
            this._setupBlinking(groupId, config);
        } else {
            this._stopBlinking(groupId, config);
        }

        const sourceId = `csv-${groupId}`;
        this._getVariantPrefixes(config).forEach(prefix => {
            const variantSuffix = this._getVariantSuffix(prefix);
            const layers = [
                `${sourceId}-fill${variantSuffix}`,
                `${sourceId}-line${variantSuffix}`,
                `${sourceId}-label${variantSuffix}`,
                `${sourceId}-symbol${variantSuffix}`,
                `${sourceId}-circle${variantSuffix}`,
                `${sourceId}-clusters${variantSuffix}`,
                `${sourceId}-cluster-count${variantSuffix}`
            ];

            layers.forEach(layerId => {
                if (this._map.getLayer(layerId)) {
                    this._map.setLayoutProperty(layerId, 'visibility', visible ? 'visible' : 'none');
                }
            });
        });

        if (visible && config.refresh && config.url && !this._refreshTimers.has(groupId)) {
            this._setupCSVRefresh(groupId, config);
        } else if (!visible && this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
            this._refreshTimers.delete(groupId);
        }

        return true;
    }

    _removeCSVLayer(groupId, config) {
        this._stopBlinking(groupId, config);

        const sourceId = `csv-${groupId}`;
        this._getVariantPrefixes(config).forEach(prefix => {
            const variantSuffix = this._getVariantSuffix(prefix);
            const layers = [
                `${sourceId}-fill${variantSuffix}`,
                `${sourceId}-line${variantSuffix}`,
                `${sourceId}-label${variantSuffix}`,
                `${sourceId}-symbol${variantSuffix}`,
                `${sourceId}-circle${variantSuffix}`,
                `${sourceId}-clusters${variantSuffix}`,
                `${sourceId}-cluster-count${variantSuffix}`
            ];

            layers.forEach(layerId => {
                if (this._map.getLayer(layerId)) {
                    this._map.removeLayer(layerId);
                }
            });
        });

        if (this._map.getSource(sourceId)) {
            this._map.removeSource(sourceId);
        }

        return true;
    }

    // Image layer methods
    async _createImageLayer(groupId, config, visible) {
        if (!this._map.getSource(groupId) && visible) {
            if (!config.url || !config.bounds) {
                console.error(`Image layer ${groupId} missing URL or bounds`);
                return false;
            }

            try {
                const url = config.refresh ?
                    (config.url.includes('?') ? `${config.url}&_t=${Date.now()}` : `${config.url}?_t=${Date.now()}`) :
                    config.url;

                await this._loadImage(url);

                const bounds = config.bounds || config.bbox;
                this._map.addSource(groupId, {
                    type: 'image',
                    url: url,
                    coordinates: [
                        [bounds[0], bounds[3]], // top-left
                        [bounds[2], bounds[3]], // top-right
                        [bounds[2], bounds[1]], // bottom-right
                        [bounds[0], bounds[1]]  // bottom-left
                    ],
                    ...(config.attribution && { attribution: config.attribution })
                });

                const layerConfig = this._createLayerConfig({
                    id: groupId,
                    source: groupId,
                    style: {
                        'raster-opacity': config.style?.['raster-opacity'] || config.opacity || 0.85,
                        'raster-fade-duration': 0
                    },
                    visible
                }, 'raster');

                this._addLayerWithSlot(layerConfig, LayerOrderManager.getInsertPosition(this._map, 'img', null, config, this._orderedGroups));

                if (config.refresh) {
                    this._setupImageRefresh(groupId, config);
                }
            } catch (error) {
                console.error(`Failed to load image for layer ${groupId}:`, error);
                return false;
            }
        } else {
            this._updateImageLayerVisibility(groupId, config, visible);
        }

        return true;
    }

    _loadImage(url) {
        return new Promise((resolve, reject) => {
            const img = new Image();
            img.crossOrigin = "Anonymous";
            img.onload = () => resolve(img);
            img.onerror = reject;
            img.src = url;
        });
    }

    /**
     * Set up blinking for a layer
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @private
     */
    _setupBlinking(groupId, config) {
        if (this._blinkTimers.has(groupId)) {
            return;
        }

        const blinkConfig = config.blink;
        if (!blinkConfig || !blinkConfig.condition) {
            return;
        }

        const interval = blinkConfig.interval || 500;
        let isVisible = true;

        const timer = setInterval(() => {
            isVisible = !isVisible;
            const opacity = isVisible ? 1 : 0;

            const layerIds = this.getLayerGroupIds(groupId, config);
            layerIds.forEach(layerId => {
                const layer = this._map.getLayer(layerId);
                if (layer) {
                    const type = layer.type;
                    let opacityProp;

                    switch (type) {
                        case 'fill': opacityProp = 'fill-opacity'; break;
                        case 'line': opacityProp = 'line-opacity'; break;
                        case 'symbol': opacityProp = 'icon-opacity'; break;
                        case 'circle': opacityProp = 'circle-opacity'; break;
                        default: return;
                    }

                    // Get base opacity from config or default to 1
                    const styleType = type === 'symbol' ? 'symbol' : type;
                    const baseOpacity = (config.style && config.style[opacityProp]) !== undefined
                        ? config.style[opacityProp]
                        : 1;

                    const expression = [
                        'case',
                        blinkConfig.condition,
                        opacity === 1 ? baseOpacity : 0,
                        baseOpacity // Default opacity for non-matching features
                    ];

                    try {
                        this._map.setPaintProperty(layerId, opacityProp, expression);

                        // If symbol layer, also handle text-opacity
                        if (type === 'symbol') {
                            const textBaseOpacity = (config.style && config.style['text-opacity']) !== undefined
                                ? config.style['text-opacity']
                                : 1;

                            const textExpression = [
                                'case',
                                blinkConfig.condition,
                                opacity === 1 ? textBaseOpacity : 0,
                                textBaseOpacity
                            ];
                            this._map.setPaintProperty(layerId, 'text-opacity', textExpression);
                        }
                    } catch (e) {
                        // Ignore errors if property is not supported by the layer type
                    }
                }
            });
        }, interval);

        this._blinkTimers.set(groupId, timer);
    }

    /**
     * Stop blinking for a layer
     * @param {string} groupId - Layer group identifier
     * @private
     */
    _stopBlinking(groupId, config = null) {
        if (this._blinkTimers.has(groupId)) {
            clearInterval(this._blinkTimers.get(groupId));
            this._blinkTimers.delete(groupId);

            // Reset opacity for all layers in this group if config is provided
            if (config) {
                const layerIds = this.getLayerGroupIds(groupId, config);
                layerIds.forEach(layerId => {
                    const layer = this._map.getLayer(layerId);
                    if (layer) {
                        const type = layer.type;
                        let opacityProp;

                        switch (type) {
                            case 'fill': opacityProp = 'fill-opacity'; break;
                            case 'line': opacityProp = 'line-opacity'; break;
                            case 'symbol': opacityProp = 'icon-opacity'; break;
                            case 'circle': opacityProp = 'circle-opacity'; break;
                            default: return;
                        }

                        try {
                            // Reset to config style or default (1)
                            const baseOpacity = (config.style && config.style[opacityProp]) !== undefined
                                ? config.style[opacityProp]
                                : 1;
                            this._map.setPaintProperty(layerId, opacityProp, baseOpacity);

                            if (type === 'symbol') {
                                const textBaseOpacity = (config.style && config.style['text-opacity']) !== undefined
                                    ? config.style['text-opacity']
                                    : 1;
                                this._map.setPaintProperty(layerId, 'text-opacity', textBaseOpacity);
                            }
                        } catch (e) { }
                    }
                });
            }
        }
    }

    /**
     * Ensure an icon is loaded into the map
     * @param {string|Array} iconImage - Path or URL to the icon image, or a Mapbox expression
     */
    async _ensureIconLoaded(iconImage) {
        if (!iconImage) return;

        const icons = this._extractIconsFromExpression(iconImage);
        for (const iconPath of icons) {
            if (!this._map.hasImage(iconPath)) {
                try {
                    const image = await this._loadImage(iconPath);
                    if (!this._map.hasImage(iconPath)) {
                        this._map.addImage(iconPath, image);
                    }
                } catch (error) {
                    console.error(`Failed to load icon: ${iconPath}`, error);
                }
            }
        }
    }

    /**
     * Extract all unique icon paths from a Mapbox expression or string
     * @param {string|Array} expression - The icon-image value
     * @returns {Set<string>} - Set of unique icon paths
     * @private
     */
    _extractIconsFromExpression(expression) {
        const icons = new Set();

        const traverse = (expr) => {
            if (typeof expr === 'string') {
                // Only treat as icon path if it looks like a path/URL
                if (expr.includes('/') || expr.includes('.') || expr.startsWith('http')) {
                    icons.add(expr);
                }
            } else if (Array.isArray(expr)) {
                // Skip the first element which is the operator (match, get, case, etc.)
                // Start from index 1 and traverse nested arrays or strings
                for (let i = 1; i < expr.length; i++) {
                    traverse(expr[i]);
                }
            }
        };

        traverse(expression);
        return icons;
    }

    async _loadAndRegisterIconImage(iconUrl) {
        if (!iconUrl || typeof iconUrl !== 'string') return iconUrl;

        if (!iconUrl.includes('/') && !iconUrl.includes('.')) {
            return iconUrl;
        }

        const imageName = iconUrl.split('/').pop().replace(/\.[^/.]+$/, '');

        if (this._map.hasImage(imageName)) {
            return imageName;
        }

        try {
            const img = await this._loadImage(iconUrl);
            this._map.addImage(imageName, img);
            return imageName;
        } catch (error) {
            return iconUrl;
        }
    }

    async _prepareSymbolLayerIcons(style) {
        if (!style || typeof style !== 'object') return style;

        const modifiedStyle = { ...style };

        if (modifiedStyle['icon-image']) {
            const iconImage = modifiedStyle['icon-image'];

            // Handle both simple strings and Mapbox expressions
            if (typeof iconImage === 'string') {
                modifiedStyle['icon-image'] = await this._loadAndRegisterIconImage(iconImage);
            } else if (Array.isArray(iconImage)) {
                // Handle expressions - load all icon paths within the expression
                await this._loadIconsFromExpression(iconImage);
                // Keep the expression as-is, just ensure all referenced icons are loaded
            }
        }

        return modifiedStyle;
    }

    async _loadIconsFromExpression(expression) {
        const traverse = async (expr) => {
            if (Array.isArray(expr)) {
                for (let i = 1; i < expr.length; i++) {
                    if (typeof expr[i] === 'string') {
                        const looksLikeIcon = expr[i].includes('.png') || expr[i].includes('.jpg') ||
                            expr[i].includes('.svg') || expr[i].includes('.jpeg') ||
                            expr[i].includes('.gif') || expr[i].startsWith('http://') ||
                            expr[i].startsWith('https://') || expr[i].startsWith('assets/') ||
                            expr[i].startsWith('data/') || expr[i].startsWith('images/');

                        if (looksLikeIcon) {
                            expr[i] = await this._loadAndRegisterIconImage(expr[i]);
                        }
                    } else if (Array.isArray(expr[i])) {
                        await traverse(expr[i]);
                    }
                }
            }
        };

        await traverse(expression);
    }

    _setupImageRefresh(groupId, config) {
        if (this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
        }

        const timer = setInterval(async () => {
            if (!this._map.getSource(groupId)) {
                clearInterval(timer);
                this._refreshTimers.delete(groupId);
                return;
            }

            try {
                const timestamp = Date.now();
                const url = config.url.includes('?') ?
                    `${config.url}&_t=${timestamp}` :
                    `${config.url}?_t=${timestamp}`;

                await this._loadImage(url);

                const source = this._map.getSource(groupId);
                source.updateImage({
                    url: url,
                    coordinates: source.coordinates
                });
            } catch (error) {
                console.error(`Error refreshing image layer ${groupId}:`, error);
            }
        }, config.refresh);

        this._refreshTimers.set(groupId, timer);
    }

    _updateImageLayerVisibility(groupId, config, visible) {
        if (this._map.getLayer(groupId)) {
            this._map.setLayoutProperty(groupId, 'visibility', visible ? 'visible' : 'none');
        }

        if (visible && config.refresh && !this._refreshTimers.has(groupId)) {
            this._setupImageRefresh(groupId, config);
        } else if (!visible && this._refreshTimers.has(groupId)) {
            clearInterval(this._refreshTimers.get(groupId));
            this._refreshTimers.delete(groupId);
        }

        return true;
    }

    _removeImageLayer(groupId, config) {
        if (this._map.getLayer(groupId)) {
            this._map.removeLayer(groupId);
        }
        if (this._map.getSource(groupId)) {
            this._map.removeSource(groupId);
        }
        return true;
    }

    _updateImageLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        if (this._map.getLayer(groupId)) {
            this._setOpacityPaint(groupId, 'raster-opacity', finalOpacity);
        }
        return true;
    }

    // Raster style layer methods
    _createRasterStyleLayer(groupId, config, visible) {
        const styleLayerId = config.styleLayer || groupId;

        if (this._map.getLayer(styleLayerId)) {
            this._map.setLayoutProperty(styleLayerId, 'visibility', visible ? 'visible' : 'none');

            if (visible && config.style) {
                this._applyStyleProperties(styleLayerId, config.style);
            }
        } else {
            console.warn(`Style layer '${styleLayerId}' not found in map style`);
            return false;
        }

        return true;
    }

    _applyStyleProperties(layerId, style) {
        const existingLayer = this._map.getLayer(layerId);
        const layerType = existingLayer.type;
        const { paint, layout } = this._categorizeStyleProperties(style, layerType);

        Object.entries(paint).forEach(([property, value]) => {
            try {
                this._map.setPaintProperty(layerId, property, value);
            } catch (error) {
                console.warn(`Failed to set paint property ${property} on layer ${layerId}:`, error);
            }
        });

        Object.entries(layout).forEach(([property, value]) => {
            if (property !== 'visibility') {
                try {
                    this._map.setLayoutProperty(layerId, property, value);
                } catch (error) {
                    console.warn(`Failed to set layout property ${property} on layer ${layerId}:`, error);
                }
            }
        });
    }

    /**
     * Apply an edited style object to a layer group's already-rendered map
     * layers - the live preview behind the layer editor (map-creator.html)'s Style controls.
     *
     * Each style variant ("overlay/line-color") paints its own map layer, so a
     * variant's properties go only to the sublayers carrying its suffix, and
     * each sublayer gets the same filter + default merge _createLayerConfig
     * applied when the layer was built - so a default that branches on
     * feature-state keeps this layer's hover/selection highlight, and a
     * property in `resetProperties` (one the style editor removed) falls back
     * to the atlas default rather than the bare style-spec one.
     *
     * Only repaints layers that exist: a property needing a pass the group
     * never created (text-field on a layer with no symbol pass) shows up when
     * the config is re-added, not here.
     *
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration carrying the edited style
     * @param {string[]} resetProperties - Style keys to clear
     * @returns {boolean} - Success status
     */
    applyLayerGroupStyle(groupId, config, resetProperties = []) {
        if (!this._map || !config) return false;

        const variants = this._parseStyleVariants(config.style)
            .map(variant => ({ ...variant, suffix: this._getVariantSuffix(variant.prefix) }))
            .sort((a, b) => b.suffix.length - a.suffix.length);
        const baseVariant = variants.find(variant => !variant.suffix);

        const resets = new Map();
        resetProperties.forEach(key => {
            const slashIdx = key.indexOf('/');
            const prefix = slashIdx > 0 ? key.substring(0, slashIdx) : '';
            const property = slashIdx > 0 ? key.substring(slashIdx + 1) : key;
            if (!resets.has(prefix)) resets.set(prefix, {});
            resets.get(prefix)[property] = undefined;
        });

        this.getLayerGroupIds(groupId, config).forEach(layerId => {
            const mapLayer = this._map.getLayer(layerId);
            if (!mapLayer) return;

            // Cluster layers paint from the clustering options rather than the
            // layer's own style (see createLayerGroup), so leave them alone.
            if (/-clusters$|-cluster-count$/.test(layerId)) return;

            const variant = variants.find(v => v.suffix && layerId.endsWith(v.suffix)) || baseVariant;
            if (!variant) return;

            const variantStyle = this._filterStyleForLayerType({
                ...(resets.get(variant.prefix) || {}),
                ...variant.style
            }, mapLayer.type);

            // Secondary variants are pure overlays and take no defaults, the
            // same way _createLayerConfig treats them.
            const defaultStyles = variant.prefix ? {} : this._getDefaultStylesForLayerType(mapLayer.type);

            this._applyStyleProperties(layerId, this._intelligentStyleMerge(variantStyle, defaultStyles));

            // GeoJSON-family layers carry their filters on the map layers, so an
            // edited layer or overlay filter is re-applied here too.
            if (GEOJSON_FAMILY_TYPES.has(config.type) && typeof mapLayer.source === 'string' && mapLayer.source.startsWith('geojson-')) {
                const unclustered = config.clustered ? ['!', ['has', 'point_count']] : null;
                try {
                    this._map.setFilter(layerId, this._composeFilters(config.filter, unclustered, variant.style.filter));
                } catch (error) {
                    console.warn(`Failed to update filter for ${layerId}:`, error);
                }
            }
        });

        return true;
    }

    _updateRasterStyleLayerVisibility(groupId, config, visible) {
        return this._createRasterStyleLayer(groupId, config, visible);
    }

    _removeRasterStyleLayer(groupId, config) {
        return this._updateRasterStyleLayerVisibility(groupId, config, false);
    }

    _updateRasterStyleLayerOpacity(groupId, config, opacity) {
        // Apply config.opacity as a multiplier if it exists
        const finalOpacity = (config.opacity !== undefined && config.opacity !== 1)
            ? opacity * config.opacity
            : opacity;

        const styleLayerId = config.styleLayer || groupId;
        if (this._map.getLayer(styleLayerId)) {
            const existingLayer = this._map.getLayer(styleLayerId);
            if (existingLayer.type === 'raster') {
                this._setOpacityPaint(styleLayerId, 'raster-opacity', finalOpacity);
            }
        }
        return true;
    }

    // Layer group toggle methods
    _createLayerGroupToggle(groupId, config, visible) {
        if (config.groups) {
            config.groups.forEach(subGroup => {
                const allLayers = this._map.getStyle().layers
                    .map(layer => layer.id)
                    .filter(id =>
                        id === subGroup.id ||
                        id.startsWith(`${subGroup.id}-`) ||
                        id.startsWith(`${subGroup.id} `)
                    );
                this._updateLayerVisibility(allLayers, visible);
            });
        }
        return true;
    }

    _updateLayerGroupToggleVisibility(groupId, config, visible) {
        return this._createLayerGroupToggle(groupId, config, visible);
    }

    _updateLayerVisibility(layers, isVisible) {
        layers.forEach(layerId => {
            if (this._map.getLayer(layerId)) {
                this._map.setLayoutProperty(
                    layerId,
                    'visibility',
                    isVisible ? 'visible' : 'none'
                );
            }
        });
    }

    /**
     * Get all layers associated with a layer group
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @returns {Array} - Array of layer IDs
     */
    getLayerGroupIds(groupId, config) {
        const variantPrefixes = this._getVariantPrefixes(config);

        switch (config.type) {
            case 'style':
                if (config.layers) {
                    const styleLayers = this._map.getStyle().layers;
                    return config.layers.flatMap(layer => {
                        return styleLayers
                            .filter(styleLayer => styleLayer['source-layer'] === layer.sourceLayer)
                            .map(styleLayer => styleLayer.id);
                    });
                }
                return [];
            case 'vector':
                return variantPrefixes.flatMap(prefix => {
                    const suffix = this._getVariantSuffix(prefix);
                    return [
                        `vector-layer-${groupId}${suffix}`,
                        `vector-layer-${groupId}-outline${suffix}`,
                        `vector-layer-${groupId}-circle${suffix}`,
                        `vector-layer-${groupId}-text${suffix}`
                    ];
                }).filter(id => this._map.getLayer(id));
            case 'tms':
            case 'gee-app':
                return [`tms-layer-${groupId}`].filter(id => this._map.getLayer(id));
            case 'cog':
                return [`cog-layer-${groupId}`].filter(id => this._map.getLayer(id));
            case 'wmts':
                return [`wmts-layer-${groupId}`].filter(id => this._map.getLayer(id));
            case 'wms':
                return [`wms-layer-${groupId}`].filter(id => this._map.getLayer(id));
            case 'overpass':
            case 'arcgis':
            case 'js':
            case 'routes':
            case 'geojson': {
                const sourceId = `geojson-${groupId}`;

                if (config.clusterSeparateBy) {
                    const cache = this._layerCache.get(groupId);
                    if (cache && cache.subSources) {
                        return cache.subSources.flatMap(subSourceId => {
                            const segregateSuffix = subSourceId.replace(`geojson-${groupId}-`, '');
                            return variantPrefixes.flatMap(prefix => {
                                const variantSuffix = this._getVariantSuffix(prefix);
                                const idSuffix = `-${segregateSuffix}${variantSuffix}`;
                                return [
                                    `${subSourceId}-fill${idSuffix}`,
                                    `${subSourceId}-line${idSuffix}`,
                                    `${subSourceId}-label${idSuffix}`,
                                    `${subSourceId}-symbol${idSuffix}`,
                                    `${subSourceId}-circle${idSuffix}`,
                                    `${subSourceId}-clusters${idSuffix}`,
                                    `${subSourceId}-cluster-count${idSuffix}`
                                ];
                            });
                        }).filter(id => this._map.getLayer(id));
                    }
                }

                return variantPrefixes.flatMap(prefix => {
                    const variantSuffix = this._getVariantSuffix(prefix);
                    return [
                        `${sourceId}-fill${variantSuffix}`,
                        `${sourceId}-line${variantSuffix}`,
                        `${sourceId}-label${variantSuffix}`,
                        `${sourceId}-symbol${variantSuffix}`,
                        `${sourceId}-circle${variantSuffix}`,
                        `${sourceId}-clusters${variantSuffix}`,
                        `${sourceId}-cluster-count${variantSuffix}`
                    ];
                }).filter(id => this._map.getLayer(id));
            }
            case 'csv':
            case 'sheet': {
                const sourceId = `csv-${groupId}`;
                return variantPrefixes.flatMap(prefix => {
                    const variantSuffix = this._getVariantSuffix(prefix);
                    return [
                        `${sourceId}-fill${variantSuffix}`,
                        `${sourceId}-line${variantSuffix}`,
                        `${sourceId}-label${variantSuffix}`,
                        `${sourceId}-symbol${variantSuffix}`,
                        `${sourceId}-circle${variantSuffix}`,
                        `${sourceId}-clusters${variantSuffix}`,
                        `${sourceId}-cluster-count${variantSuffix}`
                    ];
                }).filter(id => this._map.getLayer(id));
            }
            case 'img':
            case 'raster-style-layer':
                return [config.styleLayer || groupId];
            default:
                return [];
        }
    }

    /**
     * Check if a layer group exists on the map
     * @param {string} groupId - Layer group identifier
     * @param {Object} config - Layer configuration
     * @returns {boolean} - True if layer group exists
     */
    hasLayerGroup(groupId, config) {
        const layerIds = this.getLayerGroupIds(groupId, config);
        return layerIds.length > 0;
    }

    /**
     * Categorize style properties into paint and layout based on layer type
     * @param {Object} style - Style object with mixed paint/layout properties
     * @param {string} layerType - The layer type (e.g., 'raster', 'fill', 'line')
     * @returns {Object} - Object with separate paint and layout properties
     */
    _categorizeStyleProperties(style, layerType) {
        if (!style || typeof style !== 'object') {
            return { paint: {}, layout: {} };
        }

        const paint = {};
        const layout = {};

        // Get property lists for this layer type
        const layoutProps = [
            ...(this._stylePropertyMapping.layout.common || []),
            ...(this._stylePropertyMapping.layout[layerType] || [])
        ];
        const paintProps = this._stylePropertyMapping.paint[layerType] || [];

        // Categorize each property in the style object
        Object.keys(style).forEach(property => {
            // First check if this property is valid for this layer type
            const isValidForLayerType = this._isPropertyValidForLayerType(property, layerType);
            if (!isValidForLayerType) {
                // Skip invalid properties completely - don't add them to either paint or layout
                return;
            }

            if (layoutProps.includes(property)) {
                layout[property] = style[property];
            } else if (paintProps.includes(property)) {
                paint[property] = style[property];
            } else if (guessPropertyKind(property) === 'layout') {
                // Not in the tables for this layer type - fall back to the
                // shared name-pattern guess (js/mapbox-style-spec.js)
                layout[property] = style[property];
            } else {
                paint[property] = style[property];
            }
        });

        // Rewrite any name-field lookup (however deeply nested inside a
        // step/match/case/... expression) to the current locale's fallback
        // chain - see js/locale-text-field.js. A locale change afterward is
        // re-applied to already-created layers separately (see
        // js/locale-map-sync.js); this only has to get it right at
        // creation time.
        if (layout['text-field'] !== undefined) {
            layout['text-field'] = localizeTextField(layout['text-field'], localeManager.getLanguageCodes());
        }

        return { paint, layout };
    }

    /**
     * Check if a property is valid for a given layer type
     * @param {string} property - The property name
     * @param {string} layerType - The layer type (fill, line, symbol, circle, etc.)
     * @returns {boolean} - True if property is valid for this layer type
     */
    _isPropertyValidForLayerType(property, layerType) {
        // Define invalid property patterns for each layer type
        // Note: text- properties are NOT filtered out because text layers are created separately as symbol type
        const invalidPatterns = {
            symbol: [
                /^fill-/,        // fill-color, fill-opacity, etc.
                /^line-/,        // line-color, line-width, etc.
                /^circle-/       // circle-radius, circle-color, etc.
            ],
            fill: [
                /^fill-extrusion-/, // fill-extrusion-height, fill-extrusion-color, etc.
                /^line-/,        // line-color, line-width, etc.
                /^icon-/,        // icon-image, icon-color, etc.
                /^circle-/,      // circle-radius, circle-color, etc.
                /^text-/,        // text-field, text-color, etc.
                /^symbol-/       // symbol-sort-key, etc.
            ],
            'fill-extrusion': [
                /^fill-(?!extrusion)/, // fill-color, fill-opacity, etc. but not fill-extrusion-*
                /^line-/,        // line-color, line-width, etc.
                /^icon-/,        // icon-image, icon-color, etc.
                /^circle-/,      // circle-radius, circle-color, etc.
                /^text-/,        // text-field, text-color, etc.
                /^symbol-/       // symbol-sort-key, etc.
            ],
            line: [
                /^fill-/,        // fill-color, fill-opacity, etc.
                /^icon-/,        // icon-image, icon-color, etc.
                /^circle-/,      // circle-radius, circle-color, etc.
                /^text-/,        // text-field, text-color, etc.
                /^symbol-/       // symbol-sort-key, etc.
            ],
            circle: [
                /^fill-/,        // fill-color, fill-opacity, etc.
                /^line-/,        // line-color, line-width, etc.
                /^icon-/,        // icon-image, icon-color, etc.
                /^text-/,        // text-field, text-color, etc.
                /^symbol-/       // symbol-sort-key, etc.
            ]
        };

        const patterns = invalidPatterns[layerType];
        if (!patterns) {
            // For unknown layer types, be permissive
            return true;
        }

        // Check if property matches any invalid pattern
        return !patterns.some(pattern => pattern.test(property));
    }

    /**
     * Filter style properties to only include those valid for the specified layer type
     * @param {Object} style - The complete style object
     * @param {string} layerType - The layer type (fill, line, symbol, circle, etc.)
     * @returns {Object} - Filtered style object
     */
    _filterStyleForLayerType(style, layerType) {
        if (!style || typeof style !== 'object') {
            return {};
        }

        const filteredStyle = {};

        Object.keys(style).forEach(property => {
            if (this._isPropertyValidForLayerType(property, layerType)) {
                filteredStyle[property] = style[property];
            }
        });

        return filteredStyle;
    }

    /**
     * Add a layer to the map with proper slot or position handling
     * Reference: https://docs.mapbox.com/mapbox-gl-js/api/map/#map#addlayer
     * @param {Object} layerConfig - Layer configuration object
     * @param {string|null} insertPosition - Slot name ('bottom', 'middle', 'top') or layer ID to insert before
     */
    _addLayerWithSlot(layerConfig, insertPosition) {
        // Check if insertPosition is a slot name
        const slotNames = ['bottom', 'middle', 'top'];

        if (insertPosition && slotNames.includes(insertPosition)) {
            // Use slot-based insertion
            // Reference: https://docs.mapbox.com/style-spec/reference/layers/#layer-properties
            layerConfig.slot = insertPosition;
            this._map.addLayer(layerConfig);
        } else if (insertPosition) {
            // Use traditional beforeId insertion
            this._map.addLayer(layerConfig, insertPosition);
        } else {
            // No position specified, append to end
            this._map.addLayer(layerConfig);
        }
    }

    /**
     * Create layer configuration with properly categorized paint/layout properties
     * @param {Object} config - Layer configuration
     * @param {string} layerType - The layer type
     * @returns {Object} - Layer configuration with separated paint/layout
     */
    _createLayerConfig(config, layerType) {
        // Secondary style variants are pure overlays — they should not inherit
        // defaults from `_defaults.json` (only the base variant does).
        const applyDefaults = config.applyDefaults !== false;
        const defaultStyles = applyDefaults ? this._getDefaultStylesForLayerType(layerType) : {};

        // Intelligently merge user styles with defaults (preserving feature-state logic)
        const mergedStyles = this._intelligentStyleMerge(config.style || {}, defaultStyles);

        const { paint, layout } = this._categorizeStyleProperties(mergedStyles, layerType);

        const layerConfig = {
            id: config.id,
            type: layerType,
            source: config.source,
            layout: {
                visibility: config.initiallyChecked !== false ? 'visible' : 'none',
                ...layout
            },
            paint: paint
        };

        // Add optional properties
        if (config['source-layer']) {
            layerConfig['source-layer'] = config['source-layer'];
        }
        if (config.filter) {
            layerConfig.filter = config.filter;
        }
        // Always add metadata for layer ordering, merging with any existing metadata
        layerConfig.metadata = {
            ...(config.metadata || {}),
            groupId: config.groupId || config.id,
            layerType: layerType
        };
        // Captured so updateSymbolLayerIconSizes can double it for selected
        // features later - icon-size itself can't be a feature-state
        // expression since that's a layout property.
        if (layerType === 'symbol' && layout['icon-image'] && typeof layout['icon-size'] === 'number') {
            layerConfig.metadata.baseIconSize = layout['icon-size'];
        }
        if (config.minzoom !== undefined) {
            layerConfig.minzoom = config.minzoom;
        }
        if (config.maxzoom !== undefined) {
            layerConfig.maxzoom = config.maxzoom;
        }

        return layerConfig;
    }

    /**
     * Get default styles for a specific layer type
     * @param {string} layerType - The layer type (fill, line, symbol, circle, etc.)
     * @returns {Object} - Default styles for this layer type
     */
    _getDefaultStylesForLayerType(layerType) {
        if (!this._defaultStyles || !this._defaultStyles.vector) {
            return {};
        }

        // Map layer types to default style categories
        const styleMap = {
            'fill': this._defaultStyles.vector.fill || {},
            'fill-extrusion': this._defaultStyles.vector['fill-extrusion'] || {},
            'line': this._defaultStyles.vector.line || {},
            'symbol': this._defaultStyles.vector.text || {},
            'circle': this._defaultStyles.vector.circle || {},
            'raster': this._defaultStyles.raster || {}
        };

        return styleMap[layerType] || {};
    }

    /**
     * Slot a user-provided value into a default style expression's fallback
     * branch, so the expression's feature-state (hover/selected) branches
     * survive. Works for any paint property, not just colors - a pinned
     * `line-width` or `fill-opacity` would otherwise flatten the highlight.
     * @param {*} userValue - User-provided value (color, number, or expression)
     * @param {*} defaultStyleExpression - Default style expression (may contain feature-state logic)
     * @returns {*} - Combined style expression
     */
    _combineWithDefaultStyle(userValue, defaultStyleExpression) {
        // No user value: keep the default untouched. Checked explicitly rather
        // than by falsiness, since 0 is a legitimate width/opacity.
        if (userValue === undefined || userValue === null || userValue === '') {
            return defaultStyleExpression;
        }

        // If default style is not an expression (just a simple value), return the user value
        if (!Array.isArray(defaultStyleExpression)) return userValue;

        // If the user value contains a zoom expression (interpolate/step with zoom), use it directly
        if (Array.isArray(userValue) && this._hasZoomExpression(userValue)) {
            return userValue;
        }

        // A value that brings its own hover/selected branches (the style editor's
        // state overrides) wins outright: nested inside the default's fallback it
        // would never be reached, since the default's state branches match first.
        if (Array.isArray(userValue) && this._hasFeatureState(userValue)) {
            return userValue;
        }

        // Clone the default style expression to avoid modifying the original
        const result = JSON.parse(JSON.stringify(defaultStyleExpression));

        // Handle different types of expressions
        if (result[0] === 'case') {
            // Simple case expression - replace the fallback value (last value)
            result[result.length - 1] = userValue;
        } else if (result[0] === 'interpolate' && result[2] && Array.isArray(result[2]) && result[2][0] === 'zoom') {
            // Interpolate expression with zoom - replace fallback values in nested case expressions
            this._replaceColorsInInterpolateExpression(result, userValue);
        } else {
            // For other expression types, return the user value directly
            return userValue;
        }

        return result;
    }

    /**
     * Whether an expression branches on feature-state anywhere inside it -
     * i.e. whether overwriting it would cost the layer its hover/selection
     * highlight.
     * @param {*} expression - The expression to check
     * @returns {boolean}
     */
    _hasFeatureState(expression) {
        if (!Array.isArray(expression)) return false;
        if (expression[0] === 'feature-state') return true;
        return expression.some(part => Array.isArray(part) && this._hasFeatureState(part));
    }

    /**
     * Check if an expression contains zoom-based logic
     * @param {*} expression - The expression to check
     * @returns {boolean} - True if expression has zoom logic
     */
    _hasZoomExpression(expression) {
        if (!Array.isArray(expression)) return false;

        // Check if this is an interpolate or step expression with zoom
        if ((expression[0] === 'interpolate' || expression[0] === 'step') &&
            expression.length > 2 &&
            Array.isArray(expression[2]) &&
            expression[2][0] === 'zoom') {
            return true;
        }

        // Recursively check nested expressions
        for (let i = 1; i < expression.length; i++) {
            if (Array.isArray(expression[i]) && this._hasZoomExpression(expression[i])) {
                return true;
            }
        }

        return false;
    }

    /**
     * Replace colors in interpolate expressions while preserving structure
     * @param {Array} interpolateExpr - The interpolate expression to modify
     * @param {*} newColor - The new color to use
     */
    _replaceColorsInInterpolateExpression(interpolateExpr, newColor) {
        // For interpolate expressions like: ["interpolate", ["linear"], ["zoom"], 6, caseExpr1, 16, caseExpr2]
        // We need to replace the fallback color in each case expression
        for (let i = 4; i < interpolateExpr.length; i += 2) {
            const valueExpr = interpolateExpr[i];
            if (Array.isArray(valueExpr) && valueExpr[0] === 'case') {
                // Replace the fallback color (last value) in the case expression
                valueExpr[valueExpr.length - 1] = newColor;
            }
        }
    }

    /**
     * Intelligently merge user styles with default styles
     * @param {Object} userStyles - User-provided styles
     * @param {Object} defaultStyles - Default styles with feature-state logic
     * @returns {Object} - Merged styles
     */
    _intelligentStyleMerge(userStyles, defaultStyles) {
        if (!defaultStyles || typeof defaultStyles !== 'object') {
            return userStyles || {};
        }
        if (!userStyles || typeof userStyles !== 'object') {
            return defaultStyles;
        }

        const mergedStyles = {};

        // First, add all default styles
        Object.keys(defaultStyles).forEach(property => {
            mergedStyles[property] = defaultStyles[property];
        });

        // Then, intelligently merge user styles
        Object.keys(userStyles).forEach(property => {
            const userValue = userStyles[property];
            const defaultValue = defaultStyles[property];

            // A default that branches on feature-state carries this layer's
            // hover/selection highlight, so fold the user value into its
            // fallback branch rather than overwriting it. This used to be
            // gated on `-color`, which silently cost any layer pinning a
            // `line-width` or `fill-opacity` (OSM/Overpass layers, notably)
            // its highlight on those properties.
            if (this._hasFeatureState(defaultValue)) {
                mergedStyles[property] = this._combineWithDefaultStyle(userValue, defaultValue);
            } else {
                mergedStyles[property] = userValue;
            }
        });

        // Special handling for text-halo-color: use fill-color as fallback if text-halo-color not provided
        if (!userStyles['text-halo-color'] && userStyles['fill-color'] && defaultStyles['text-halo-color']) {
            mergedStyles['text-halo-color'] = this._combineWithDefaultStyle(
                userStyles['fill-color'],
                defaultStyles['text-halo-color']
            );
        }

        return mergedStyles;
    }

    /**
     * Update line layers with dynamic sort keys for hover/selection z-ordering
     * @param {Set} selectedFeatureIds - Set of selected feature IDs
     * @param {Set} hoveredFeatureIds - Set of hovered feature IDs
     */
    updateLineLayerSortKeys(selectedFeatureIds, hoveredFeatureIds) {
        const style = this.getStyle();
        if (!style || !style.layers) return;

        const selectedIds = Array.from(selectedFeatureIds);
        const hoveredIds = Array.from(hoveredFeatureIds);

        // Skip when nothing changed — setLayoutProperty triggers a worker relayout
        // of the line geometry, so re-applying an identical sort key is pure cost.
        const signature = `${selectedIds.join(',')}|${hoveredIds.join(',')}`;
        if (signature === this._lastSortKeySignature) return;
        this._lastSortKeySignature = signature;

        // Defer the relayout to the next frame. Changing line-sort-key forces
        // Mapbox to re-tessellate every line-outline layer on the worker, which
        // blocks the next WebGL repaint — on mobile this delays selection markers
        // and the selection layer by ~1s. Deferring lets the selection visuals
        // paint first; the z-ordering settles a frame later.
        if (this._sortKeyRAF) cancelAnimationFrame(this._sortKeyRAF);
        this._sortKeyRAF = requestAnimationFrame(() => {
            this._sortKeyRAF = null;
            style.layers.forEach(layer => {
                if (layer.type === 'line' && layer.id.includes('-outline')) {
                    const sortKeyExpression = [
                        'case',
                        ['in', ['id'], ['literal', selectedIds]], 3,
                        ['in', ['id'], ['literal', hoveredIds]], 1,
                        2
                    ];

                    try {
                        this._map.setLayoutProperty(layer.id, 'line-sort-key', sortKeyExpression);
                    } catch (error) {
                        console.warn(`Failed to update sort key for ${layer.id}:`, error);
                    }
                }
            });
        });
    }

    /**
     * Double icon-size for selected features on symbol layers whose base size
     * was captured at creation (layer.metadata.baseIconSize - see
     * _createLayerConfig). icon-size is a layout property, and Mapbox GL
     * rejects feature-state expressions on layout properties, so selection is
     * matched the same way updateLineLayerSortKeys matches it: a literal list
     * of selected feature ids re-applied via setLayoutProperty.
     * @param {Set} selectedFeatureIds - Set of selected feature IDs
     */
    updateSymbolLayerIconSizes(selectedFeatureIds) {
        const style = this.getStyle();
        if (!style || !style.layers) return;

        const selectedIds = Array.from(selectedFeatureIds);

        const signature = selectedIds.join(',');
        if (signature === this._lastIconSizeSignature) return;
        this._lastIconSizeSignature = signature;

        style.layers.forEach(layer => {
            const baseSize = layer.metadata?.baseIconSize;
            if (layer.type !== 'symbol' || typeof baseSize !== 'number') return;

            const sizeExpression = selectedIds.length
                ? ['case', ['in', ['id'], ['literal', selectedIds]], baseSize * 2, baseSize]
                : baseSize;

            try {
                this._map.setLayoutProperty(layer.id, 'icon-size', sizeExpression);
            } catch (error) {
                console.warn(`Failed to update icon size for ${layer.id}:`, error);
            }
        });
    }

    /**
     * Cleanup all layer groups and dispose of the API
     */
    cleanup() {
        // Clean up time change event listener
        if (this._timeChangeHandler) {
            try {
                this._map.getContainer().removeEventListener('timechange', this._timeChangeHandler);
                window.removeEventListener('timechange', this._timeChangeHandler);
            } catch (error) {
                console.warn('Failed to remove time change event listener:', error);
            }
            this._timeChangeHandler = null;
        }

        // Clean up all event listeners
        this._eventListeners.forEach((listeners, eventType) => {
            listeners.forEach(listener => {
                try {
                    this._map.off(eventType, listener);
                } catch (error) {
                    console.warn(`Failed to remove event listener for ${eventType}:`, error);
                }
            });
        });

        // Clear all refresh timers
        this._refreshTimers.forEach(timer => clearInterval(timer));
        this._refreshTimers.clear();

        // Clear Planetary Computer mosaic re-registration debounce timers
        if (this._pcMosaicDebounceTimers) {
            this._pcMosaicDebounceTimers.forEach(timer => clearTimeout(timer));
            this._pcMosaicDebounceTimers.clear();
        }
        clearTimeout(this._mosaicViewportDebounceTimer);
        this._mosaicDateRanges.clear();
        this._mosaicRegisteredBbox.clear();

        // Clear caches
        this._layerCache.clear();
        this._sourceCache.clear();
        this._timeBasedLayers.clear();

        // Clean up all layer groups
        this._layerGroups.forEach((groupData, groupId) => {
            this.removeLayerGroup(groupId, groupData.config);
        });

        this._layerGroups.clear();
        this._eventListeners.clear();
        this._map = null;
    }

    // ===========================================
    // MAP QUERY AND INTERACTION METHODS
    // ===========================================

    /**
     * Query rendered features at a point or within a geometry
     * @param {Array|Object} pointOrGeometry - Point [x, y] or geometry object
     * @param {Object} options - Query options
     * @returns {Array} Array of features
     */
    queryRenderedFeatures(pointOrGeometry, options = {}) {
        try {
            return this._map.queryRenderedFeatures(pointOrGeometry, options);
        } catch (error) {
            // Handle DEM data range errors gracefully
            if (error.message && error.message.includes('out of range source coordinates for DEM data')) {
                return [];
            } else {
                // Re-throw other errors as they might be more serious
                throw error;
            }
        }
    }

    /**
     * Get current map zoom level
     * @returns {number} Current zoom level
     */
    getZoom() {
        return this._map.getZoom();
    }

    /**
     * Get current map center
     * @returns {LngLat} Current center coordinates
     */
    getCenter() {
        return this._map.getCenter();
    }

    /**
     * Ease map to a location with options
     * @param {Object} options - Ease options (center, zoom, duration, offset, etc.)
     */
    easeTo(options) {
        return this._map.easeTo(options);
    }

    /**
     * Fly to a location with options
     * @param {Object} options - Fly options (center, zoom, duration, etc.)
     */
    flyTo(options) {
        return this._map.flyTo(options);
    }

    // ===========================================
    // MAP STYLE AND LAYER INSPECTION METHODS
    // ===========================================

    /**
     * Get the current map style
     * @returns {Object} Current style object
     */
    getStyle() {
        return this._map.getStyle();
    }

    /**
     * Get a specific layer by ID
     * @param {string} layerId - Layer ID
     * @returns {Object|null} Layer object or null if not found
     */
    getLayer(layerId) {
        return this._map.getLayer(layerId);
    }

    /**
     * Get paint property value for a layer
     * @param {string} layerId - Layer ID
     * @param {string} property - Paint property name
     * @returns {*} Property value
     */
    getPaintProperty(layerId, property) {
        return this._map.getPaintProperty(layerId, property);
    }

    /**
     * Get layout property value for a layer
     * @param {string} layerId - Layer ID
     * @param {string} property - Layout property name
     * @returns {*} Property value
     */
    getLayoutProperty(layerId, property) {
        return this._map.getLayoutProperty(layerId, property);
    }

    /**
     * Set paint property for a layer
     * @param {string} layerId - Layer ID
     * @param {string} property - Paint property name
     * @param {*} value - Property value
     */
    setPaintProperty(layerId, property, value) {
        return this._map.setPaintProperty(layerId, property, value);
    }

    /**
     * Set layout property for a layer
     * @param {string} layerId - Layer ID
     * @param {string} property - Layout property name
     * @param {*} value - Property value
     */
    setLayoutProperty(layerId, property, value) {
        return this._map.setLayoutProperty(layerId, property, value);
    }

    // ===========================================
    // FEATURE STATE MANAGEMENT METHODS
    // ===========================================

    /**
     * Set feature state for a specific feature
     * @param {Object} feature - Feature identifier with source and sourceLayer
     * @param {Object} state - State object to set
     */
    setFeatureState(feature, state) {
        return this._map.setFeatureState(feature, state);
    }

    /**
     * Remove feature state for a specific feature
     * @param {Object} feature - Feature identifier with source and sourceLayer
     * @param {string} stateKey - Optional state key to remove (removes all if not specified)
     */
    removeFeatureState(feature, stateKey = null) {
        if (stateKey) {
            return this._map.removeFeatureState(feature, stateKey);
        } else {
            return this._map.removeFeatureState(feature);
        }
    }

    /**
     * Get feature state for a specific feature
     * @param {Object} feature - Feature identifier with source and sourceLayer
     * @returns {Object} Current feature state
     */
    getFeatureState(feature) {
        return this._map.getFeatureState(feature);
    }

    // ===========================================
    // EVENT HANDLING METHODS
    // ===========================================

    /**
     * Add event listener to the map
     * @param {string} type - Event type
     * @param {Function} listener - Event listener function
     * @param {Object} layerIdOrOptions - Layer ID or options object
     */
    on(type, listener, layerIdOrOptions) {
        // Store the listener for cleanup
        if (!this._eventListeners.has(type)) {
            this._eventListeners.set(type, new Set());
        }
        this._eventListeners.get(type).add(listener);

        if (layerIdOrOptions) {
            return this._map.on(type, layerIdOrOptions, listener);
        } else {
            return this._map.on(type, listener);
        }
    }

    /**
     * Remove event listener from the map
     * @param {string} type - Event type
     * @param {Function} listener - Event listener function
     * @param {Object} layerIdOrOptions - Layer ID or options object
     */
    off(type, listener, layerIdOrOptions) {
        // Remove from our tracking
        if (this._eventListeners.has(type)) {
            this._eventListeners.get(type).delete(listener);
        }

        if (layerIdOrOptions) {
            return this._map.off(type, layerIdOrOptions, listener);
        } else {
            return this._map.off(type, listener);
        }
    }

    /**
     * Add one-time event listener to the map
     * @param {string} type - Event type
     * @param {Function} listener - Event listener function
     * @param {Object} layerIdOrOptions - Layer ID or options object
     */
    once(type, listener, layerIdOrOptions) {
        const wrappedListener = (...args) => {
            // Remove from our tracking when it fires
            if (this._eventListeners.has(type)) {
                this._eventListeners.get(type).delete(wrappedListener);
            }
            return listener(...args);
        };

        // Store the wrapped listener for cleanup
        if (!this._eventListeners.has(type)) {
            this._eventListeners.set(type, new Set());
        }
        this._eventListeners.get(type).add(wrappedListener);

        if (layerIdOrOptions) {
            return this._map.once(type, layerIdOrOptions, wrappedListener);
        } else {
            return this._map.once(type, wrappedListener);
        }
    }

    // ===========================================
    // CONTAINER AND DOM METHODS
    // ===========================================

    /**
     * Get the map container element
     * @returns {HTMLElement} Map container
     */
    getContainer() {
        return this._map.getContainer();
    }

    /**
     * Get the map canvas element
     * @returns {HTMLCanvasElement} Map canvas
     */
    getCanvas() {
        return this._map.getCanvas();
    }

    // ===========================================
    // UTILITY METHODS
    // ===========================================

    /**
     * Check if a layer exists on the map
     * @param {string} layerId - Layer ID to check
     * @returns {boolean} True if layer exists
     */
    hasLayer(layerId) {
        return !!this._map.getLayer(layerId);
    }

    /**
     * Check if a source exists on the map
     * @param {string} sourceId - Source ID to check
     * @returns {boolean} True if source exists
     */
    hasSource(sourceId) {
        return !!this._map.getSource(sourceId);
    }

    /**
     * Get a source by ID
     * @param {string} sourceId - Source ID
     * @returns {Object|null} Source object or null if not found
     */
    getSource(sourceId) {
        return this._map.getSource(sourceId);
    }

    /**
     * Get all layer IDs that match a specific pattern or criteria
     * @param {string|RegExp|Function} matcher - String pattern, RegExp, or function to match layers
     * @returns {Array} Array of matching layer IDs
     */
    getMatchingLayerIds(matcher) {
        const style = this.getStyle();
        if (!style.layers) return [];

        return style.layers
            .filter(layer => {
                if (typeof matcher === 'string') {
                    return layer.id.includes(matcher);
                } else if (matcher instanceof RegExp) {
                    return matcher.test(layer.id);
                } else if (typeof matcher === 'function') {
                    return matcher(layer);
                }
                return false;
            })
            .map(layer => layer.id);
    }

    /**
     * Batch update multiple paint properties for a layer
     * @param {string} layerId - Layer ID
     * @param {Object} properties - Object with property names as keys and values as values
     */
    batchSetPaintProperties(layerId, properties) {
        Object.entries(properties).forEach(([property, value]) => {
            this.setPaintProperty(layerId, property, value);
        });
    }

    /**
     * Batch update multiple layout properties for a layer
     * @param {string} layerId - Layer ID
     * @param {Object} properties - Object with property names as keys and values as values
     */
    batchSetLayoutProperties(layerId, properties) {
        Object.entries(properties).forEach(([property, value]) => {
            this.setLayoutProperty(layerId, property, value);
        });
    }
} 