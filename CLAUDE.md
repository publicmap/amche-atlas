# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Development Commands

- `npm start` or `npm run dev` - Start development server on port 4035
- `npm run build` - Build for production using Vite
- `npm run preview` - Preview built files on port 4035
- `npm test` - Run tests with Vitest
- `npm run test:watch` - Run tests in watch mode
- `npm run test -- path/to/test.js` - Run a single test file
- `npm run lint` - Run JSON linting for atlas configuration files
- `npx playwright test` - Run end-to-end tests (requires dev server running)

## Architecture Overview

This is **amche-atlas**, a web-based GIS platform for interactive spatial data visualization. The application uses a static site architecture with minimal dependencies, designed for simplicity and community contribution.

### Technology Stack
- **Mapbox GL JS** - Client-side map rendering and interactivity
- **jQuery** - DOM manipulation
- **Shoelace** - UI components (primarily for layer controls)
- **Tailwind CSS** - Responsive CSS framework
- **Vite** - Build tool and development server
- **Vitest** - Testing framework

### Core Architecture

**Debounced Updates Pattern**

The application uses setTimeout-based debouncing rather than direct event-driven updates in several critical areas:

- **URL Updates** (`url-manager.js`): 300ms debounce prevents excessive browser history entries when multiple state changes occur rapidly (e.g., selecting multiple features, adjusting layers)
- **Map Interactions**: Debouncing prevents performance issues from frequent map events (pan, zoom, hover)

**Why debouncing instead of direct events:**
- **Browser History Management**: Each URL change creates a history entry; debouncing batches related changes into a single entry
- **Performance**: Serializing layer configurations (including GeoJSON) and updating URLs is expensive; batching reduces overhead
- **User Experience**: Prevents the "back" button requiring many clicks to return to a previous meaningful state

**Tradeoffs:**
- More complex debugging (asynchronous updates, race conditions)
- Potential for option conflicts when multiple debounced calls override each other (see `setStateManager` handling selection layer updates)
- Less predictable timing compared to synchronous event handlers

**When working with debounced updates:**
- Be aware that the last call's options will override earlier calls within the debounce window
- Use console logging to trace the sequence of calls and their options
- Consider whether state changes need to merge options rather than replace them

**Configuration-Driven Maps**
The entire application is driven by JSON configuration files in `/config/`:
- `_defaults.json` - Default styling for atlas and layer types
- `index.atlas.json` - Main map configuration
- `*.atlas.json` - Additional themed configurations

The JSON configurations are cascaded as follows:
1. `_defaults.json` is loaded first
2. `index.atlas.json` is loaded second
3. `*.atlas.json` are loaded third

This makes it possible to scope customizations to specific atlases or layers without affecting other atlases or repeating definitions.

**URL API**

The application supports a URL API for deep linking and sharing map configurations. The following parameters are supported:
- `?atlas=filename` - Load local config file
- `?atlas=https://...` - Load remote config
- `?atlas={"name":"..."}` - Inline JSON config
- `?atlas=https://docs.google.com/spreadsheets/d/...` - An atlas kept in a Google Sheet (`js/sheet-atlas.js`, read by `js/config-cache.js`; guide in `docs/guides/sheet-atlas.md`)
- `?layers=layer1,layer2` - Override visible layers

Available API options and examples are maintained in `/docs/API.md`

**Modular JavaScript Structure (`/js/`)**
- `map-init.js` - Application entry point and map initialization. This is the main file that is loaded when the application is started and resolves the various atlas configurations and layer presets to apply.
- `layer-registry.js` - Central registry managing layer presets and atlas configurations. This is used to load the various layer presets and atlas configurations.
- `map-layer-controls.js` - Main UI for layer toggles (uses Shoelace components)
- `map-feature-control.js` - Feature inspection and interaction
- `url-manager.js` - URL parameter handling and permalink management
- `mapbox-api.js` - Mapbox GL JS abstraction layer
- `layer-creator-ui.js` - UI for creating custom layers dynamically
- `map-control-bar.js` - The map console at the top-left. Collapsed, it is just the current atlas's label over its header image (`js/console/console-head.js`): icon, name and under it a search icon with the place at the map center. Clicking it grows the console into Find (`js/console/find-panel.js`) with the search field focused: the first row is menu, the search field (its placeholder that place, its filters at its end) and close; the atlas label is the row under it; the status line is the map actions (`layer-stack-footer.js`), starting with the Share link, 3D and location icons. Clicking the label turns Find to atlas mode: the search field gives way to the label's way back ("← Goa › Atlas Details"), and the label grows to give the atlas's description, its top-level `attribution` (docs/API.md "Atlas-level `attribution`", also the fallback for its layers' `attribution`) and a line naming the maps it opens with, which opens every one of its maps grouped by source (`js/console/atlas-sources.js`: by `attribution`, each with its thumbnail and eye; clicking one opens it in the layer editor), and the list under the search field becomes every atlas (`js/console/find-atlases.js`) - routes, locations, features and maps are not listed - with the in-view filter and the atlases' own `tags` as the tag chips. Each atlas is a card in `js/console/atlas-cards.js`: a header row of icon, name, a badge and the eye over its header image - the current atlas's card has its eye on; the others are just the header, their badge and eye showing on hover; cards keep an order set by the map's location (index, those in view smallest first, then those outside nearest first), not by which atlas is on; the badge zooms to the atlas and reads its `areaOfInterest` on an active (current or hovered) card, otherwise - for an atlas outside the view, which has no eye and must be zoomed to before it can be picked - its distance and an arrow toward it (`bboxDistance` in `js/console/find-scope.js`, kept live as the map moves); a global atlas (no extent, or a whole-world one) says "Global" with no zoom; picking one switches atlas and stays in atlas mode. In Find's usual mode the search field has two mutually exclusive modes at its right end (`js/console/find-filters.js`): the funnel (default) filters to the maps on the map and to the map view (`js/console/find-scope.js`), opening a row of the two toggles with what each leaves out; the diagram browses every map by tag, opening the tag chips (`js/console/tag-filter.js`) and setting the filters aside until it is left. Then horizontal tabs - Routes, Locations, Places, Features, Map, with counts, only for sections with results (`js/console/find-sections.js`) - that scroll one list holding every section (`js/console/find-results.js`, `js/console/find-features.js`; routes are route cards, `js/console/route-card.js`, which also form a route layer's legend via `js/route-legend.js`). With no query and the eye on, the Map section is the On the map list (`js/layer-stack-strip.js`, in stack order). Every map row is `layerRow` (`js/console/find-browse.js`): a square thumbnail, title over its tags, badges of its features, then zoom (a second click flies back, `js/console/layer-zoom.js`) and the show/hide eye. Every list section has the standard header (`sectionHeader` in `js/console/find-rows.js`, also followed by the Export panel in `map-export.html`): "Label (count)", and on hover square actions on all its items and a small eye over every row's eye - on, off, or part (clicking part or off turns all on, on turns all off). Active Maps (`js/console/active-maps-header.js`: starred, in view, zoom to all, hover tooltips, remove the maps that are off) keeps a map turned off in its place (`js/active-map-history.js`, per atlas in localStorage, with the config of a layer the registry doesn't know) with a delete button in place of zoom, until it is deleted; turning a map on anywhere adds it back. Feature results nest under their map and share hover/selection with the map (`js/console/feature-sync.js`). A map's details page (`js/console/layer-details.js`) opens inside Find; Edit opens the full layer editor (`map-creator.html`). In Explore, marker panels dock in a column beneath the console, under its locations Share panel (`js/console/share-locations.js`, opened from Find's Locations section); a route's stops are not docked - its card in Find shows them - and dropping a docked location on a route's line adds it to that route. Every location (the `locations` layer: saved places and route stops alike) has a pin on the map (`js/location-pins.js`) that opens its panel on click and moves it on drag. In Find's Locations section a location that routes stop at carries a badge per route (`js/console/location-routes.js`) that opens the route's card with the stop highlighted
- `route-navigation.js` - Start navigation on a route card: Mapbox Directions with steps from the device's location (the map's own location watch) through the route's stops, a turn-by-turn panel (`route-navigation-panel.js`), re-routing off the line, and the traffic layer on while it runs
- `route-sheet-layer.js` - The `routes` layer type: a route network in a Google Sheet (`route-sheet-format.js`, `route-sheet-sync.js`), its legend sync bar (`route-sheet-bar.js`) with Save / Refresh and conflict mode; see `docs/route-sheets.md`
- `layer-customizations.js` - A map's changes over its configured value (edited fields, opacity, filter), which live only in the link until saved, and how much of the link's length they use. Shown as a badge on the layer thumbnail (`layer-change-badge.js`: tooltip of the changes, "N Unsaved Changes" opens the editor in edit mode) and in the editor's Save settings (`creator-save-settings.js`: Google Sheet with its Read only switch, URL with the length bar, Export)
- `atlas-pins.js` - Converts an atlas config's `markers` / `routes` to and from the URL shorthand (see `docs/API.md` "Atlas-level markers and routes")
- `map-history.js` - Back / forward through the map's own steps (camera moves, layer and pin changes), kept in sessionStorage since the app writes the URL with `replaceState`; shown in the Share panel (`location-history.js`)
- `share-view-panel.js` - The Share panel, opened from the link icon at the start of Find's map actions: the share link and QR (`share-url-panel.js`, with the fullscreen QR and URL parameter editor), a History tab beside it with undo / redo (also Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z in `keyboard-controller.js`), and the view in other map services (`share-external-links.js`, link definitions in `external-map-links.js`, also used by the shortcut menu's Open With)
- Map tools (locate and bearing, time, measure, street view) form one rail in the top-right corner (`map-init.js`, styled in `css/map-console.css`). 3D terrain has no rail button: its controls are the Map view panel (`map-view-panel.js` / `location-view.js`, engine in `terrain-3d-control.js`), opened from the 3D icon in Find's map actions. The console's panel triggers each toggle a panel of their own under the console (`console-panel.js`): the pin beside the scale bar (bottom-right) opens Address (`map-location-menu-control.js`), above that row; the 3D icon Map view, the location icon Location (`locate-panel.js`) and the link icon Share, all at the start of Find's map actions; opening one closes the others
- `map-search-control.js` - Search providers; results render into Find via `js/search/search-suggestions-panel.js`
- `map-export-control.js` - Export map to PDF/image
- `terrain-3d-control.js` - 3D terrain visualization toggle

**Layer System**
The application supports multiple data layer types:
- `style` - Uses existing Mapbox style sources
- `vector` - Vector tiles (.pbf/.mvt) with sourceLayer
- `geojson` - GeoJSON / KML vector data
- `tms` - Raster XYZ tile services
- `wmts` - OGC WMTS endpoints
- `wms` - OGC WMS endpoints
- `cog` - Cloud Optimized GeoTIFF (HTTP range requests via Mapbox `TileProvider`)
- `csv` - Tabular data with auto-detected lat/lng columns
- `img` - Single georeferenced image overlay
- `raster-style-layer` - Toggle for a raster layer in the base Mapbox style
- `layer-group` - Bundled toggle for multiple existing layer IDs

`docs/API.md` → **Layer Source Formats** is the canonical reference for every type's fields and examples. **When adding a new layer type, you MUST update `docs/API.md` in the same change** — the doc has an "Adding a New Layer Type" checklist that enumerates every file to touch (dispatch switches in `js/mapbox-api.js`, `getInsertPosition` in `js/layer-order-manager.js`, the new type's docs section). Treat the doc update as part of the implementation, not a follow-up.

**Layer Ordering Logic**
The layer ordering system ensures consistent visual stacking between URL parameters, map rendering, and the console's On the map list / marker badges:

1. **URL Convention**: `?layers=layer1,layer2,layer3`
   - First layer in URL (`layer1`) appears **on top** visually
   - Last layer in URL (`layer3`) appears **at bottom** visually

2. **Map Rendering Order**: Layers are added in **REVERSE** of URL order
   - Mapbox GL JS renders: last added = on top, first added = at bottom
   - To achieve URL convention (first = top), layers are added in reverse
   - Example: URL `[layer1,layer2,layer3]` → Added as `[layer3, layer2, layer1]`

3. **Basemap vs Overlay Groups**:
   - Layers tagged with `basemap` are grouped separately from overlays
   - Basemaps are always added **before** overlays (bottom of stack)
   - **Both groups are reversed** during map rendering to maintain first-in-URL = top convention
   - Example URL: `?layers=overlay1,overlay2,basemap1,basemap2`
     - Map addition order: `basemap2 → basemap1 → overlay2 → overlay1`
     - Visual stack (top to bottom): `overlay1, overlay2, basemap1, basemap2`

4. **Internal Layer Storage** (MapLayerControl._state.groups):
   - Layers are stored in **config/visual order** (same as URL order)
   - NOT stored in map rendering order
   - This means: first in `_state.groups` = first in URL = top visually
   - When generating URLs, layers are taken from `_state.groups` as-is (no reversal needed)

5. **Initial Load Logic** (js/map-init.js):
   - If URL has `?layers=` parameter: layers are loaded from URL in specified order
   - If no URL parameter: layers marked `initiallyChecked: true` in config are loaded
   - Config order is preserved when no URL parameter is present
   - URL layer order always takes precedence over config order
   - Layers in config are stored in visual order (first = top)

6. **Centralized Logic** (js/layer-order-manager.js):
   - `urlOrderToMapOrder()`: Converts URL order to map rendering order (reverses both groups)
   - `mapOrderToUrlOrder()`: Returns layers as-is (no reversal - already in URL order)
   - `getInspectorDisplayOrder()`: Returns layers in URL/visual order, split into overlays/basemaps sections with active/selected layers sorted to top within each - used by the console's On the map list (js/layer-stack-strip.js) and the marker badges (js/map-marker-manager.js)
   - All layer ordering must use these methods for consistency

### Key Files
- `index.html` - Main application entry point
- `css/styles.css` - Global styles and Tailwind customizations
- `config/_defaults.json` - Default styling for layer types
- `vite.config.js` - Build configuration with Vitest and Playwright setup
- `service-worker.js` - PWA offline support

### Special Purpose Pages
- `/bus/` - Transit route explorer application
- `/game/` - Interactive map-based game
- `/warper/` - Tool for georeferencing maps with mapwarper.net integration
- `/contact/` - Contact form page

### Configuration System

Maps are configured through:
1. **Atlas Configs** (`*.atlas.json`) - Reference layers by ID with optional overrides

The `layer-registry.js` module loads all atlas configurations at startup and maintains a central registry. This enables:
- Fast switching between different atlas views
- Layer sharing across multiple atlases
- Metadata tracking (colors, names, bounding boxes) per atlas

Example atlas structure:
```json
{
  "name": "Map Name",
  "color": "#2563eb",
  "map": { "center": [lng, lat], "zoom": 11 },
  "layers": [
    { "id": "mapbox-streets", "initiallyChecked": true },
    { "id": "forests" }
  ]
}
```

### URL Parameter System
- `?atlas=filename` - Load local config file
- `?atlas=https://...` - Load remote config
- `?atlas={"name":"..."}` - Inline JSON config
- `?layers=layer1,layer2` - Override visible layers

## Development Practices

### Code Quality
- Keep files under 300 lines
- No comments unless explicitly requested
- Follow existing code patterns and conventions
- Use project's existing libraries (jQuery, Shoelace, Tailwind)
- Fix root causes, not symptoms
- ES6 modules with explicit imports/exports

### Testing
- Tests are in `js/tests/` directory and `/e2e/` for end-to-end tests
- Use Vitest framework with globals enabled for unit tests
- Use Playwright for end-to-end browser testing
- JSON configuration validation via `js/tests/lint-json.js`
- Test coverage reports generated in `/coverage/`
- Run `npm run test:watch` for continuous testing during development

### Configuration Changes
- Always validate JSON syntax using the lint command
- Test configurations using URL parameters
- Layer presets in `_map-layer-presets.json` require `id` and `title` fields
- Atlas configs require valid `layers` array with `id` references

### Data Processing
- Data processing scripts are in `/data/` organized by data source
- Each subdirectory contains processing code for specific datasets (geojson, mapwarper, etc.)
- GeoJSON files are hosted externally (GitHub Gists, Maphub, Wikimedia Commons)
- Vector tiles hosted on IndianOpenMaps mirror
- Georeferenced rasters served via mapwarper.net TMS

### Deployment
- Main branch deploys to https://amche.in (production)
- Dev branch deploys to https://amche.in/dev (testing)
- Deployment via GitHub Pages with ~1 minute deploy time
- Use `git push origin HEAD:dev --force` to test changes live

**Adding new HTML files or directories**

The build (dev server, preview, and GitHub Pages deploy) is a single Vite config at `vite.config.mjs`. Page entry points are **auto-discovered** at config-load time by `collectHtmlEntries()`:

- Every root-level `*.html` file is automatically added as an MPA entry.
- Every top-level subdirectory containing an `index.html` is automatically added as an MPA entry under its directory name.

So adding `foo.html` at the root, or `foo/index.html` in a new subdirectory, requires **no config edits**. Just create the file and run `npm run dev` or `npm run build`.

Two cases that *do* require a config edit:

1. **Subdirectory pages with non-module `<script>` tags** (classic scripts without `type="module"`). Vite cannot bundle these, so the source `.js` files must be explicitly listed in the `viteStaticCopy` plugin targets. Existing examples: `sound/`, `warper/`, `game/`. The build-config test (`js/tests/build-config.test.js`) catches this automatically and prints the exact line to paste.

2. **A subdirectory with multiple loose HTML files** (no `index.html`), like `pages/`. These need a copy entry such as `{ src: 'pages', dest: '.' }` — already in place for the existing case.

**Verifying the build** — always run before pushing a branch with new pages:

```
npm test -- build-config
```

This asserts that auto-discovery picks up every page on disk and that every directory with non-module scripts has the matching static-copy entry. If either check fails the error message tells you exactly what to add.