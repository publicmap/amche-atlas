# URL API Documentation

The Amche Atlas application supports URL parameters for deep linking and sharing specific map configurations. All parameters can be combined to create comprehensive map states.

## Parameters

### `atlas`

Load a specific atlas configuration.

**Format:** `?atlas=<value>`

**Values:**
- `filename` - Load local config file (e.g., `?atlas=villages`)
- `https://...` - Load remote config URL
- `{"name":"..."}` - Inline JSON config
- `https://docs.google.com/spreadsheets/d/<id>/edit` - An atlas kept in a Google Sheet: its `atlas`, `layers`, `markers`, `waypoints` and `routes` tabs become the atlas's settings, maps, pins and route network (`js/sheet-atlas.js`). The sheet must be shared "Anyone with the link can view". See the [atlas in a Google Sheet](guides/sheet-atlas.md) guide, which has a starter script

**Examples:**
```
?atlas=villages
?atlas=https://example.com/map-config.json
?atlas=https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit
?atlas={"name":"Custom Map","layers":[{"id":"mapbox-streets"}]}
```

**Note:** The atlas display name comes from the config's top-level `name`; `title` is accepted as an alias for configs authored elsewhere (e.g. STAC-derived atlases). If neither is present, an imported atlas falls back to "Imported Map".

### `edit`

Open a layer in the layer editor (map-creator.html) once the map has loaded. Used by the link button in the editor, which copies the current map URL with `edit` added, so the link restores the whole scene with the editor open on that layer.

**Format:** `?edit=<layer-id>`

The parameter is read once on load and removed from the address bar. If no active layer has that id, nothing opens.

**Example:**
```
?atlas=world&layers={'id':'my-layer',...},mapbox-satellite&edit=my-layer
```

### `renderer`

Select the GL rendering library. Applies to script loading only and is read once at page load - it is not part of the debounced URL-write flow other parameters use.

**Format:** `?renderer=<value>` or `?renderer=<value>@<version>`

**Values:**
- `mapbox` - Mapbox GL JS (default, set in `index.html`'s `window.amche.RENDERER`)
- `maplibre` - MapLibre GL JS instead, with no other config changes required (see `js/gl-compat.js`). Has better complex-script (e.g. Indic) text shaping.
- `<value>@<version>` - either of the above, pinned to an exact CDN version for this load only (e.g. `maplibre@6.9.0`), instead of the version pinned in `window.amche.RENDERER_ASSETS`. The `v` prefix some npm tags use is optional (`maplibre@v6.9.0` and `maplibre@6.9.0` are equivalent). MapLibre's own UMD-vs-ES-module split (v6+ dropped the UMD build - see the `module` flag in `RENDERER_ASSETS`) is resolved from the version's major number, not assumed.

When the user picks a primary or fallback language written in an Indic script (Devanagari, Bengali, Gurmukhi, Gujarati, Odia, Tamil, Telugu, Kannada, Malayalam or Sinhala, e.g. `hi`, `gom`, `ta`) in the settings menu, the page reloads with `?renderer=maplibre` so those labels are shaped correctly (`js/renderer-switch.js`). An explicit `?renderer=` is left alone, and so is a `?lang=` already in the URL on load.

**Examples:**
```
?renderer=maplibre
?renderer=maplibre@6.9.0
?renderer=mapbox@v2.15.0
```

### `layers`

Override visible layers from the atlas configuration.

**Format:** `?layers=<layer1>,<layer2>,...`

**Values:**
- Comma-separated list of layer IDs
- Supports inline JSON layer definitions with `{...}` syntax
- Can include opacity: `{"id":"layer-name","opacity":0.5}`
- Can include a Mapbox GL filter: `{"id":"layer-name","filter":["==",["get","district"],"01"]}` — see [Feature Property Quick Filter](#feature-property-quick-filter)

**Examples:**
```
?layers=mapbox-streets,forests
?layers=goa-plots,{"id":"custom-layer","opacity":0.7}
?layers=goa-plots,{"id":"goa-plots","filter":["all",["==",["get","plot"],"17/1"]]}
```

#### Dynamic layer shortcuts

Instead of pasting a full external URL into the map creator to build a complete layer config, a layer entry in `?layers=` can be a compact `<service>:<id>` shorthand that's resolved dynamically against the service's API when the page loads — no need to know the layer's tile URL, title, or attribution in advance.

**Format:** `<service>:<id>`, or `osm(<n|w|r><id>[,…])` for OpenStreetMap elements

**Supported services:**

| `type` | `id` format | Resolved via | Produces |
|---|---|---|---|
| `allmaps` | Allmaps image ID (e.g. `bca064e512c963f0`) | `annotations.allmaps.org/images/<id>` | `tms` layer — georeferenced historic map tiles |
| `mapwarper` | MapWarper map ID (e.g. `108838`) | `mapwarper.net/api/v1/maps/<id>` | `tms` layer — georeferenced historic map tiles |
| `osm` | Written as a call, `osm(<n\|w\|r><id>)` — `n` node, `w` way, `r` relation (e.g. `osm(r21057460)`, `osm(w1362344417)`); the long `osm(<node\|way\|relation>/<id>)` form (e.g. `osm(way/1362344417)`) works too. Several comma-separated elements make one layer: `osm(w1362344417,r21057460,n123)` | OSM API v0.6 for a single element, one combined Overpass request when several are on the map (fetched once, not re-queried on pan) | `geojson` layer with the elements' geometry inlined. One element gets id `osm-<node\|way\|relation>-<id>` and its OSM name as title; a group gets `osm-<ref>-<ref>…` (e.g. `osm-w1362344417-r21057460`) and its elements' names. An element in a group that isn't found is left out; the layer fails only if none are found |
| `stac` | A STAC Item JSON URL, or a `developmentseed.org/stac-map/` viewer share link — URL-encoded (see [`cog` — STAC support](#stac-support)) | Fetches the STAC Item JSON directly | `cog` layer pointing at the item's best-matching COG asset |
| `parivesh` | `<docTypemappingId>/<refId>/<refType>/<uuid>[/<version>]` from a PARIVESH `downloadDocument` KML link, or the whole link URL-encoded (e.g. `40829/98845457/caf/e6bee99c-e43e-4f12-b86b-66e78f78029c`) | Fetches the KML through the CORS proxy (parivesh.nic.in blocks browser reads) once at load | `geojson` layer with the converted features inlined, id `parivesh-<refId>-<docTypemappingId>` |
| `route` | `-<rid>:<engine>-<profile>(<markerId>,<markerId>[,…])` — this route's own id, then a routing service and profile, then two or more [`markers`](#markers) ids. E.g. `route-1:mapbox-driving(1,2)`, `route-1:osrm-driving(1,2)` | The named service in `js/search/directions-router.js`'s `ROUTING_ENGINES`, waypoint coordinates resolved from `?markers=` | `geojson` layer — the route line with every property the routing API returned, plus a Point per waypoint tagged `role` = `start` / `waypoint` / `end` |

**Examples:**
```
?layers=allmaps:bca064e512c963f0
?layers=mapwarper:108838
?layers=osm(r21057460)
?layers=mapbox-streets,osm(w28845634)
?layers=osm(w1362344417),osm(n123456),osm(r21057460)
?layers=osm(way/1362344417)
?layers=osm(w1362344417,r21057460,n123456)
?layers=stac:https%3A%2F%2Fexample.com%2Fitems%2Fscene.json
?layers=parivesh:40829/98845457/caf/e6bee99c-e43e-4f12-b86b-66e78f78029c&zoomTo=parivesh-98845457-40829
?layers=route-1:mapbox-driving(1,2)&markers=1(73.81,15.49),2(73.83,15.51)
?layers=route-1:mapbox-walking(1,2,3)&markers=1(73.81,15.49),2(73.82,15.50),3(73.83,15.51)
?layers=route-1:osrm-driving(1,2)&markers=1(73.81,15.49),2(73.83,15.51)
```

**Routes:** unlike every other dynamic layer shortcut, `route` carries its own user-facing id in the type token itself — `route-<rid>:...`, defaulting to its creation order ("1", "2", ...) — so it stays a stable reference the way a [`markers`](#markers) id does. The call then names the routing service and profile that produced the route, so a shared link reproduces that route rather than re-routing with whatever the current default happens to be. Each `route-<rid>:` entry is one route and becomes one layer, so several routes on a map is several entries: `?layers=route-1:mapbox-driving(1,2),route-2:mapbox-cycling(3,4)`. Every service's routes render in the same route layer style, with the line telling the kind of travel apart: driving solid, cycling dashed, walking dotted and thinner. Mapbox `driving` is routed with live traffic, and the route ignoring traffic is fetched alongside it and drawn as a muted second line underneath (a `route-alternative` feature) - the shortest way if traffic were no object. Older links naming `mapbox-driving-traffic` read as `mapbox-driving`. Each route also carries a badge - a disc in its colour with its travel mode's icon (a `route-badge` Point on the line, drawn from `js/search/route-badge.js`), the same mark as on its route card in Find. Routes through the same stops, such as one trip in several modes, share a colour unless one is given in the link, and are told apart by line style and badge.

**Services** live in `ROUTING_ENGINES` (`js/search/directions-router.js`) — currently `mapbox` (profiles `driving`, `walking`, `cycling`) and `osrm` (`driving` only; the public demo server serves a car profile only). Adding a service there is all it takes for `<service>-<profile>(…)` to work in the URL. A profile the named service doesn't offer falls back to that service's default rather than failing the route, and naming a service explicitly is taken at its word — only the default service (`mapbox`) falls back to another when its API fails.

**Waypoints are marker ids, not coordinates**, comma-separated like every other shorthand argument list (see `js/shorthand-id-utils.js`) — no pair-separator needed, since each argument is a single id. Each referenced id must have a matching `<id>(...)` entry in `?markers=` (which is parsed first, before any `route-<rid>:` entry is resolved — see `js/map-init.js`); an id with no match drops the whole route, logged the same way an unresolvable `allmaps:`/`mapwarper:` id is. The first id is the start, the last the destination, any in between are stops. The engine-profile token may be omitted — `route-1:(1,2)` uses the default service and the profile last picked in the *Navigation options* row of the Visible Features menu (`js/search/directions-profile.js`). A route drawn in the app — from an "X to Y" search, or a **Navigate** action in that menu — writes itself into the `directions` layer and stamps this same shorthand onto the URL, so sharing a drawn route hands over a short link rather than an inlined FeatureCollection of every coordinate. The markers it references are recolored/labeled as route waypoints (matching a drawn route's look) once both `?markers=` and this layer have resolved.

**The `directions` layer follows its routes.** Like [`mask`](#mask), it is a system layer present in every atlas (`index.atlas.json` defines it; it is injected into any atlas that doesn't — see `SYSTEM_LAYERS` in `js/map-init.js`) and it is only on the map while it holds something: the first route drawn switches it on, and the last one removed switches it off again, so it never sits empty in the layer stack or in a shared URL. Switching it off — its toggle in the layer drawer, or its eye in the console's On the map list (the atlas view's Active filter) — discards the routes drawn in it rather than hiding them, along with the waypoint pins the routing placed itself; a pin that was already on the map when a route adopted it stays behind as an ordinary marker. Routes restored from a `route-<rid>:` link have a layer each and behave the same way.

**Breaking change:** the previous `osm:<node|way|relation>/<id>` form (e.g. `osm:relation/21057460`) is no longer parsed — use `osm(r21057460)` or `osm(relation/21057460)`.

**Breaking change:** the previous `route:<engine>-<profile>(<lng>/<lat>|<lng>/<lat>[|…])` form (raw coordinates, no route id) is no longer parsed.

**Opacity:** the plain string form has no room for extra properties. To set opacity on a dynamic layer, use the equivalent `{"type":"<service>","id":"<id>","opacity":<0-1>}` object form instead — this is also what the app writes back to the URL automatically when you adjust opacity on a dynamically-resolved layer:
```
?layers={"type":"osm","id":"r21057460","opacity":0.5}
```

**Adding the same source via the map creator:** `map-creator.html` accepts the equivalent full URL pasted directly into the URL box, and auto-fills title/attribution/style via `js/layer-source-resolver.js` — the same module this shorthand dispatcher pulls from (see Implementation below):
- Allmaps: `https://viewer.allmaps.org/?url=...`, `https://annotations.allmaps.org/images/<id>`, or `https://allmaps.xyz/images/<id>/{z}/{x}/{y}@2x.png`
- MapWarper: `https://mapwarper.net/maps/<id>`
- OSM: `https://www.openstreetmap.org/<node|way|relation>/<id>`
- STAC: a STAC Item JSON URL, or a `https://developmentseed.org/stac-map/?href=...` viewer share link

**Implementation:** each service's API calls live in its own module — `js/allmaps-url-api.js`, `js/mapwarper-url-api.js`, `js/osm-url-api.js` (with `js/osm-element-groups.js` for `osm(...)` lists and combined fetches), `js/stac-url-api.js`, `js/parivesh-url-api.js`, `js/route-url-api.js`. `js/layer-source-resolver.js` exports a `DYNAMIC_SHORTHAND_PROVIDERS` table (`{allmaps, mapwarper, osm, stac, parivesh, route} -> {resolveFromId}`) wrapping those modules — it's also where `map-creator.html`'s "Add Layer" URL box resolves the same services' *full URL* forms (via `resolveLayerSource()`/`detectLayerSourceType()`), so there's one place that knows about each service rather than two. `js/dynamic-layer-shorthand.js`'s `expandDynamicLayerShorthand()` looks up the shorthand's `type` in that table; adding a new service means adding one module plus one entry in `DYNAMIC_SHORTHAND_PROVIDERS`. The `type:id` string is parsed by `parseDynamicLayerShorthandString()` (in `dynamic-layer-shorthand.js`) wherever `?layers=` is split into individual entries — `js/map-utils.js`'s `URLUtils.parseLayersFromUrl()` (startup) and `js/url-manager.js`'s `parseLayersFromUrl()` (runtime). Resolution happens once, during `js/map-init.js`'s `loadConfiguration()`, before the layer ever reaches `MapboxAPI`; the compact shorthand — not the resolved config — is what's kept in the shareable URL.

**A note on the `stac` shorthand's id:** unlike `allmaps`/`mapwarper`/`osm` (short opaque IDs), the `stac` shorthand's id is itself a full URL. A bare STAC Item URL with no query string (e.g. `https://host/items/scene.json`) can be used as-is. A `stac-map` viewer link carries its own `&`-separated query params (`href=`, `bbox=`, `viz=`), which would otherwise be parsed as top-level `?layers=`-sibling parameters — percent-encode the whole viewer URL (as in the example above) before appending it after `stac:`.

### `selected`

Deep link to specific selected features on the map, or trigger a location click at the hash position.

**Format:** `?selected=<layerId>:<featureId1>,<featureId2>;<layerId2>:<featureId3>`

**Format (location click):** `?selected` (no value) — combined with a map position hash

**Syntax:**
- Multiple layers separated by semicolons (`;`)
- Each layer segment: `layerId:featureId1,featureId2,...`
- Multiple features from the same layer separated by commas (`,`)
- Feature IDs are the raw IDs from the data source (feature.id, properties.id, or properties.fid)

**Location click behavior:**
When `?selected` is present without a value and a position hash (`#zoom/lat/lng`) is in the URL, the map simulates a click at that location on load. This selects any features at the point, creates a marker, and opens the feature inspector — identical to a user clicking the map. This is the same location-based restoration `markers=` uses (see below); `?selected` on its own is the shorthand for a single point taken from the hash instead of an explicit `lng,lat`.

**Note:** the app no longer writes `?selected=<layerId>:<featureId>` when sharing a URL — every selection already has a marker, and `markers=` (below) carries its location, which is enough to recover the same features on load without also duplicating them here. The `layerId:featureId` form is still parsed for links shared before this change, and remains available for hand-written deep links that must pin an exact feature ID rather than a location.

**Examples:**
```
Single feature:
?selected=goa-plots:12345

Multiple features from one layer:
?selected=goa-plots:12345,67890,11111

Multiple features across layers:
?selected=goa-plots:12345,67890;goa-buildings:11111,22222;roads:999

Combined with layers:
?layers=goa-plots,goa-buildings&selected=goa-plots:12345;goa-buildings:67890

Location click (select whatever is at this point):
?atlas=goa-land-atlas&selected#18/15.54845/73.8187

Location click with layers (auto-adds a marker at the hash position and selects
whatever features are found there once those layers finish loading):
?atlas=goa&layers=local-body,plots,2019-czmp-tidal-hazard-line,2019-czmp-khazan,2021-regional-plan,locations,mapbox-admin-lines,mapbox-satellite&selected#16.53/15.604468/73.810136
```

**Notes:**
- Features are automatically selected when the page loads
- Selections persist across map interactions
- Use Cmd/Ctrl+Click to add to existing selections
- Click empty area to clear all selections
- Location click waits for map tiles to load before firing

### `geolocate`

Trigger geolocation to center the map on the user's current location.

**Format:** `?geolocate=true`

**Example:**
```
?geolocate=true
```

**Notes:**
- The parameter tracks the camera lock, not the GPS watch. Unlocking the map from your location (panning away, or clicking the orientation button while locked) removes `geolocate` from the URL even though the location dot stays on, so a reload or shared link lands on the map position in the hash instead of snapping back to the user's location.
- Turning GPS off also removes the parameter.

### `q`

Pre-populate the search query and trigger a location search.

**Format:** `?q=<search-term>`

**Example:**
```
?q=Panaji
?q=Cabo de Rama Fort
```

### `compare`

Enable swipe-comparison ([mapbox-gl-compare](https://github.com/mapbox/mapbox-gl-compare)) for a single layer. A vertical slider splits the map: the **before** side shows the existing map with all current layers, and the **after** side shows the named layer isolated over the basemap. The layer is hidden on the before side so it appears on only one side of the swipe. Only one layer can be compared at a time.

The layer must also be loaded (via `?layers=` or the atlas config) for the comparison to appear.

**Format:** `?compare=<layer-id>`

**Example:**
```
?layers=goa-plots,goa-satellite&compare=goa-satellite
```

### `mask`

Mask the map to one layer's polygons: everything **outside** them is covered by the atlas's `mask` layer, so the target area reads as a cutout of the surrounding map. Only one layer can be used as a mask at a time.

**Format:** `?mask=<layer-id>`

**Example:**
```
?layers=goa-village,mapbox-satellite&mask=goa-village
```

The cutout is generated at runtime by `js/map-mask-manager.js` and written into the `mask` layer's GeoJSON — it is never read from a file:

- Polygons come from `querySourceFeatures` on the target layer's style sublayers, so only geometry present in the **currently loaded tiles** is cut out, and each sublayer's live Mapbox filter (including the quick property filter set from a feature's inspector row) is applied.
- If any feature of that layer is **selected**, only the selection is cut out.
- The union of those polygons is subtracted from a world-extent polygon with [turf](https://turfjs.org/) (`union` then `difference`).
- A [`clip` layer](https://docs.mapbox.com/mapbox-gl-js/example/clip-layer/) (`mask-clip`) is added over the same geometry and kept at the top of the style, so basemap labels, POIs and 3D models inside the masked area are **erased** rather than drawn on top of the mask fill. A clip layer only affects layers below it, hence the placement. Narrow it with `clipLayerTypes` on the `mask` layer's config (an array of `"symbol"` / `"model"`, default both), or switch it off with `"clipLayerTypes": false`.

**Notes:**
- For vector tile layers the loaded geometry changes as you pan and zoom, so the mask is **rebuilt on every camera change** (driven by the map's `idle` event, debounced, and skipped when the collected geometry is unchanged). Expect the cutout to sharpen as more detailed tiles arrive.
- The layer must be loaded (via `?layers=` or the atlas config) for the mask to appear; `?mask=` waits for it, then gives up after ~6s.
- The atlas must define a layer with the id `mask` (`index.atlas.json` does, and it is injected into any atlas that doesn't — see `SYSTEM_LAYERS` in `js/map-init.js`). Style the cutout by styling that layer.
- When no polygons are loaded for the target layer, nothing is masked rather than everything — a full-world mask would just blank the map.
- Toggle it from the UI with **Mask** on a layer's details page in the console's Find, or switch it off from the mask cell beside the layer's thumbnail in the console's On the map list.

### `footer`

The map footer, on by default: a status bar at the bottom of the screen (`js/footer/map-footer.js`). At the top, first in the Locations row, is a search field, which is not a tab but a filter - it shows the place in view, and when it is focused and typed in it narrows the maps, locations and routes the tabs list (Enter carries the words on to Find); then a tab for the index atlas, the current atlas and every other atlas the maps on the map come from, and Data. Clicking an atlas tab only selects it, and double-clicking it makes it the current atlas (`?atlas=`), switching live without reloading the page; while a [child atlas](#child-atlases) is current, its parent's tab is shown just before it: the ribbon above the bar then shows that atlas's maps, as chips with their switches. The current atlas's tab is solid amber with rounded bottom corners and a round **×** at the end of its name that closes it (the index tab has none; a selected tab that is not current has an outlined circle of the same size in its place, which makes that atlas the current one in a single click). Every atlas tab has the same second line, so tabs do not change height: the number of maps the atlas holds, with the number of places the atlas lists beside it; the name carries the number of its maps that are on, `Goa (5)`. The tag band above takes the same amber so the two read as one piece (the footer has no rules between its levels: atlas tabs, then the maps, then locations and routes, are told apart by fill). Closing sends the map back to the index atlas; the selected tab, whose ribbon is showing, is filled and the tag band takes its fill, so the two can be told apart. Under the ribbon a row of filters (`js/footer/footer-ribbon.js`) scrolls sideways: **Starred** (the default: starred maps and those that are on or start on), **Recent** (maps that were on and are not now), **All**, then the atlas's tags. Picking a tag replaces the row with that tag - with a close button - followed by the tags within it, one level at a time, and the ribbon shows the maps under it. The list icon at the end of the ribbon turns it into a vertical list of the same maps, and is the only thing that expands it (focusing the search field also does, so the matches can be read). At the top of the footer a **Locations** row and a **Routes** row hold a tab for each location and route; a location's tab opens its panel in the footer (a click on the map opens the new location's), a route's tab its route card. The map shrinks to fit the open section (the footer is at most 60% of the screen, the map at least 40%); a click on the map folds it, and the tab stays marked as the last one. The current atlas's tab is always marked, and starts as the last selection with every section folded. The console is unchanged while this is in preview, but the top-right dock for location panels is not used with the footer on.

**Format:** `?footer=0` turns it off, `?footer=1` back on. The choice is kept in this browser, so the parameter is only needed once.

**Example:** `?atlas=goa&footer=0`

### `terrain`

Control 3D terrain visualization and exaggeration level.

**Format:** `?terrain=<exaggeration>`

**Values:**
- `0` - Disable terrain
- `0.5` to `3.0` - Terrain exaggeration multiplier (default: `1.5`)

**Examples:**
```
?terrain=0        (disable terrain)
?terrain=1.5      (default exaggeration)
?terrain=2.5      (more dramatic terrain)
```

### `animate`

Enable automatic camera animation around the terrain.

**Format:** `?animate=true`

**Example:**
```
?terrain=2&animate=true
```

### `fog`

Control atmospheric fog rendering in 3D view.

**Format:** `?fog=false` (fog is enabled by default)

**Example:**
```
?terrain=2&fog=false
```

### `wireframe`

Display terrain as a wireframe mesh for debugging.

**Format:** `?wireframe=true`

**Example:**
```
?terrain=2&wireframe=true
```

### `hillshade`

Show a shaded-relief layer generated from the active terrain source's elevation data.

**Format:** `?hillshade=true`

**Example:**
```
?terrain=2&hillshade=true
```

### `terrainSource`

Select the terrain data source (default: `mapbox` under Mapbox GL JS, `maplibre` under MapLibre GL JS - Mapbox's DEM tileset requires Mapbox GL JS's own session-token auth and doesn't load under MapLibre).

**Format:** `?terrainSource=<source>`

**Values:**
- `mapbox` (default renderer) - Mapbox's own terrain-DEM tileset
- `maplibre` (default under MapLibre) - Mapterhorn's free terrain tiles, the source used by MapLibre GL JS's own 3D terrain example
- `cartodem` - ISRO/Bhuvan CartoDEM 30m

**Example:**
```
?terrain=2&terrainSource=maplibre
```

### `fov`

Camera field of view for the 3D / terrain view.

**Format:** `?fov=<value>`

**Values:** `0.1` to `1.5` (default: `0.643`)

**Example:**
```
?terrain=2&fov=0.8
```

### `bearing`

Map rotation, in degrees clockwise from north.

**Format:** `?bearing=<degrees>`

**Example:**
```
?bearing=45
```

### `pitch`

Map tilt, in degrees.

**Format:** `?pitch=<degrees>`

**Values:** `0` to `85`

**Example:**
```
?pitch=60
```

### `time`

Selected date/time for the time control (`js/time-control.js`), shown when
any active layer has `urlTimeParam`, `timeProperty`, or `pcMosaicSearch`
defined. Sets the "as of" date used to filter time-based layers or, for a
Planetary Computer mosaic layer, the end of its search date range.

**Format:** `?time=<ISO 8601 timestamp>`

**Example:**
```
?time=2026-03-01T00:00:00.000Z
```

### `timeStart`

Range-start date for the time control's "Range Start" input, shown only when
an active layer defines `pcMosaicSearch` (e.g. a Planetary Computer mosaic
search — see the `tms` layer type). Combined with `time` as the search's
`datetime` range (`timeStart/time`). Omitted for layers that only use a
single as-of date (`urlTimeParam`/`timeProperty`).

**Format:** `?timeStart=<ISO 8601 timestamp>`

**Example:**
```
?timeStart=2025-01-01T00:00:00.000Z&time=2026-03-01T00:00:00.000Z
```

### `sound`

Enable the sound visualization layer.

**Format:** `?sound=true`

**Example:**
```
?sound=true
```

### `export`

Restore export (print/image) settings serialized as a JSON object. Set automatically by the export control when you share a URL with export options open.

**Format:** `?export=<json>`

**Example:**
```
?export={"format":"a4","orientation":"landscape"}
```

### `markers`

Compact encoding of the locations on the map (the [`locations`](#reserved-layer-ids) layer) — each marker its own `<id>(...)` call, comma-separated, since every marker now has a short id (see below). Set automatically when you select features, drop a marker, or share the URL.

**Format:** `?markers=<id>(<lng>,<lat>[,<name>[,<description>]][,@<dx>x<dy>][,@pin][,@c<rrggbb[aa]>]),<next marker>...`

**Example:**
```
?markers=1(73.8187,15.54845)
?markers=1(73.809867,15.606272),2(73.82,15.61)
?markers=home(73.8187,15.54845,Home,Where%20I%20live)
?markers=Assagao_Survey_17_1_BARDEZ(73.77589,15.59916)
?markers=1(73.8187,15.54845,@140x-80)
?markers=1(73.8187,15.54845,@pin)
?markers=home(73.8187,15.54845,Home,@ce32017)
```

**IDs:** any character except whitespace and the four the shorthand grammar itself needs — `(`, `)`, `,` and `:`. Everything else is allowed, non-ASCII included: the id is percent-encoded when written into the URL and decoded when read back, so `Survey_17/1`, `R&D`, `100%` and `café` all survive being shared (`café(73.8,15.5)` travels as `caf%C3%A9(73.8,15.5)`). The four exceptions can't survive it — the reader turns `%28`/`%2C` back into `(`/`,` before the call parser sees them, so such an id would split its own call apart — and whitespace is converted to `_` rather than encoded, since `%20` is noise in a shared link and the underscore reads back as a space wherever the id is shown.

A marker dropped by clicking the map is numbered serially ("1", "2", ...); one created by **choosing a search result** is named after that result's label instead, with every run of characters outside `[A-Za-z0-9_]` collapsed to a single `_` and the whole thing capped at 64 characters — so `Assagao — Survey 17/1 — BARDEZ` becomes `Assagao_Survey_17_1_BARDEZ(...)`. Generated ids stay this strict on purpose: they're read off a shared link by someone who never chose them, so `Assagao_Survey_17_1_BARDEZ` beats the punctuation of `Assagao_—_Survey_17/1_—_BARDEZ`. Choosing the same result twice suffixes the second `_2`. Either way the id can be renamed to anything unique via the "ID" field in the marker's own popup (`js/map-marker-manager.js`) — see the shared `js/shorthand-id-utils.js` library this and the [`route`](#dynamic-layer-shortcuts) waypoint references both validate ids against. `name`/`description` are optional and percent-encoded (`%20` for a space). Like an id, neither can carry a literal `,`, `(` or `)`: the reader percent-decodes the whole param before the call parser runs, so the escape is restored to the raw character and splits the call — in practice this only constrains hand-written links, since every marker the app registers carries an empty name/description.

**Panel offset:** a marker's panel opens just below-right of its point, joined to it by a leader line. Dragging the panel by its header moves it clear of whatever it covers, and that position is kept as `@<dx>x<dy>` — its pixel offset from the point at the shared view — so a link restores the arrangement, not just the locations. It is written only once a panel has actually been dragged. The two numbers are joined with `x` rather than a comma so the pair stays a single argument, and the `@` tells it apart from a name; `name`/`description` keep their own positions whether or not an offset follows. The offset is pixels from the marker, not a second map location, so the panel holds the same place beside its marker at every zoom.

**Pinned:** the pin toggle beside a selected marker's move handle keeps its panel open — feature details and all — regardless of focus or hover, instead of collapsing to a bare id chip the moment you click away from it. That state is written as the literal token `@pin`, present only once a marker has been pinned. Pinning also saves the marker's id, the same as naming it, so it survives being replaced the next time you click elsewhere on the map. A pinned marker's expanded panel is also what map export (`map-export.html`) captures: the export overlay clones each marker exactly as it currently renders on screen, so a pinned marker's feature details export just as shown, with no extra step needed to expand them first.

**Pin colour:** the pin at the start of a location panel's header is the location's pin on the map, in its colour, followed by its label. Clicking it opens a colour picker with an opacity slider; the pin on the map follows as you pick, and the colour is kept as `@c<rrggbb>` (the hex colour without its `#`, which a link would have to escape), or `@c<rrggbbaa>` for a see-through pin, the last two digits being its opacity (`@ce3201780` is half see-through). Picking a colour saves the location, as pinning does. Without one a location is orange.

**Restoration behavior:** on load, once a marker's layers are ready, its location is re-queried exactly as if the user clicked there — this recovers the same selected features without the URL needing to spell out which `layerId`/`featureId` pairs they were (that would just duplicate what the location already implies, and is what `?selected` used to carry — see above).

**Breaking change:** the previous `?markers=<lng>,<lat>|<next marker>...` format (and its `:<layerId>~<featureId>,...` legacy suffix) is no longer parsed. The call token is the id on its own — an earlier revision prefixed every call with `marker-`, redundant with the param name it always sat inside; those links still parse (no valid id contains a `-`, so the prefix is unambiguous) but are no longer written. A route referencing one of these markers as a waypoint (see [`route`](#dynamic-layer-shortcuts) below) needs its id present here to resolve.

**In an atlas config:** the same markers, and the routes between them, can be written into an atlas file so they show for everyone who opens that atlas. See [Atlas-level `markers` and `routes`](#atlas-level-markers-and-routes).

### `zoomTo`

Zoom to a layer's bounding box on load. Overrides any map location in the URL (the `#zoom/lat/lng` hash, GPS/GeoIP position and the atlas default view). The layer's `bbox` is used, falling back to its atlas's bbox. If the layer id is unknown or has no bbox, the parameter is ignored and the normal starting view applies.

The parameter stays in the URL until the map location changes (any pan, zoom, rotate or programmatic move after the zoom has settled), then it is removed.

The **Zoom to** buttons on a layer's details page (`js/console/layer-actions.js`) and in the layer editor (`map-creator.html`) are real links to `?zoomTo=<layer-id>`, so right-click → "Copy link address" gives a shareable link that frames that layer. Zooming to a layer from the console's On the map list also adds the parameter to the current URL.

**Format:** `?zoomTo=<layer-id>`

**Example:**
```
?layers=goa-plots&zoomTo=goa-plots
```

A [`parivesh:`](#dynamic-layer-shortcuts) layer's bbox comes from its fetched KML, so it works here too: `?layers=parivesh:40829/98845457/caf/<uuid>&zoomTo=parivesh-98845457-40829` (the layer id is `parivesh-<refId>-<docTypemappingId>`).

An [`osm()`](#dynamic-layer-shortcuts) layer can be named here by the same entry used in `?layers=`, in either form: `?layers=osm(w1362344417)&zoomTo=osm(w1362344417)` or `zoomTo=osm(way/1362344417)`, and a group frames all its elements: `?layers=osm(w1362344417,r21057460)&zoomTo=osm(w1362344417,r21057460)`. Its resolved layer id, `osm-<node|way|relation>-<id>` (e.g. `osm-way-1362344417`), is read too, but the app always writes the same `osm(...)` entry the layer has in `?layers=`. The bbox comes from the element's fetched geometry.

### `country`

Override the app's current locale country (see js/locale-manager.js). Defaults to `config/_defaults.json`'s `locale.country` (`null` by default, meaning "whatever the map is currently centered over" - read from the last reverse-geocode in js/map-attribution-control.js). Edited from the "Locale" section of any layer's settings modal (js/layer-settings-modal.js).

**Format:** `?country=<ISO 3166-1 alpha-2 code>`

**Example:**
```
?country=IN
```

### `lang`

Override the app's current locale primary + fallback languages (see js/locale-manager.js), as one comma-separated priority list - the first code is the primary language, every code after it is a fallback, in priority order.

Without this parameter, a non-English browser locale sets the initial values: the browser's preferred language becomes the primary and `en` the fallback (so a Hindi browser starts at `hi,en`). Region subtags are dropped (`pt-BR` -> `pt`); script subtags are kept when known (`zh-Hant`). An English (or unrecognised) browser locale falls through to `config/_defaults.json`'s `locale.primaryLanguage`/`locale.fallbackLanguages` (`en` / `[]` by default).

**Format:** `?lang=<primary ISO 639-1 code>[,<fallback ISO 639-1 code>...]`

**Example:**
```
?lang=hi,en
```

## Complete Examples

### Basic Map with Layers
```
?atlas=villages&layers=mapbox-streets,forests,water-bodies
```

### Map with Feature Selection
```
?atlas=goa&layers=goa-plots,goa-buildings&selected=goa-plots:12345,67890
```

### 3D Terrain Visualization
```
?atlas=topography&terrain=2.5&animate=true&wireframe=false
```

### Search Location with Terrain
```
?q=Dudhsagar Falls&terrain=2&geolocate=true
```

### Complex Configuration
```
?atlas=environmental&layers=protected-areas,mining-leases,forests&selected=mining-leases:L001,L002;protected-areas:PA123&terrain=1.5&q=Mollem
```

## URL Generation

The application automatically updates the URL as you interact with the map:
- Layer visibility changes update the `layers` parameter
- Feature selections update the `markers` parameter with each marker's click location (see [`markers`](#markers) — `selected` is no longer written automatically, though it's still accepted as a hand-written deep link)
- Terrain controls update terrain-related parameters
- Search queries update the `q` parameter

Use the share button to copy the current URL with all active parameters.

---

## Layer Source Formats

Layers in an atlas config are objects in the `layers` array. Each one declares a `type` that selects the loader in `js/mapbox-api.js`. This section is the canonical reference for every supported `type`. **When a new layer type is added in `mapbox-api.js`, this section MUST be updated in the same change** — see [Adding a New Layer Type](#adding-a-new-layer-type) below.

### Common Properties

Available on all layer types unless noted otherwise.

| Field | Type | Notes |
|---|---|---|
| `id` | string | Unique identifier referenced from URLs and other configs. **Required** for all types except inline `style` layers. |
| `type` | string | One of `style`, `vector`, `tms`, `gee-app`, `wmts`, `wms`, `cog`, `geojson`, `js`, `csv`, `sheet`, `routes`, `overpass`, `arcgis`, `img`, `raster-style-layer`, `layer-group`. **Required**, except on the [reserved layers](#reserved-layer-ids). |
| `title` | string | Display name in the layer control. |
| `description` | string | HTML allowed; shown in the layer info panel. |
| `tags` | string[] | Used to group layers in the UI. Prefix with `N.` (e.g. `"1.Development Plans"`) to control sort order. |
| `headerImage` | string | Thumbnail shown in the layer control. |
| `legendImage` | string \| string[] | What the legend panel shows when the layer is active: an image URL (or PDF link), or **HTML** (any value starting with `<`), see [HTML legends](#html-legends). An array shows each entry in turn. |
| `legendMap` | array | Categorical raster legend — `[{ value, color, label }, ...]`. See [Categorical Raster Legends](#categorical-raster-legends-legendmap). Raster types (`tms`, `wmts`, `wms`, `cog`) only. |
| `attribution` | string | HTML allowed. Where the data comes from: the original source first, then anything it came through, separated by commas - see [Attribution and license](#attribution-and-license). Shown in the bottom-right attribution control while the layer is visible. Falls back to the atlas's own `attribution` when not set - see [Atlas-level `attribution`](#atlas-level-attribution). |
| `license` | string | The license the data may be reused under, e.g. `CC-BY-4.0`, `CC-BY-SA-4.0`, `CC0`, `ODbL`, `Public Domain`. Kept out of `attribution`. Shown prominently in the layer editor; flagged there when missing. See [Attribution and license](#attribution-and-license). |
| `initiallyChecked` | boolean | If `true`, the layer is on at first load (unless `?layers=` overrides). |
| `opacity` | number | 0–1 multiplier applied on top of any `style` opacity. |
| `style` | object | Mapbox GL paint/layout properties. See `config/_defaults.json` for the cascade. Keys may be prefixed with `<name>/` to create additional style passes from the same source — see [Multi-pass style variants](#multi-pass-style-variants). |
| `minzoom`, `maxzoom` | number | Standard Mapbox source zoom range. |
| `filter` | array | Mapbox GL filter expression, applied on top of the layer's own rendering. `vector`/`geojson` only. Also the property a marker popup's quick property filter (see [Feature Property Quick Filter](#feature-property-quick-filter)) reads and writes live, so it round-trips through `?layers=` like `opacity` does. |
| `inspect` | object | Configures the feature popup. See [Inspect Configuration](#inspect-configuration). Set to `false`/`null` to disable interactivity. |
| `stylePreset` | string | Name of a preset declared at atlas-level under `stylePresets`. See [Atlas-level style and inspect defaults](#atlas-level-style-and-inspect-defaults). |

#### Reserved layer ids

These ids belong to layers the app writes to itself. They are present in every atlas, whatever is loaded, and cannot be changed or reused for another layer in `config/index.atlas.json`. Their entries there set only the title, description, style and inspect settings: the type (`geojson`) and the data are supplied by `config/index.js`, so the entries carry no `type`.

| Id | Layer | Written by |
|---|---|---|
| `locations` | Locations: the places saved on the map - pins, and the stops of routes - carried in `?markers=` | `js/map-marker-manager.js` |
| `directions` | Navigation Routes: routes drawn by navigation, carried as `route:` shorthand in `?layers=` | `js/search/route-store.js` |
| `mask` | Feature Mask: the cutout for [`?mask=`](#mask) | `js/map-mask-manager.js` |
| `gpx` | GPS Tracks: tracks logged from the device's location with **Log Track** in the place menu's Locate Me tab, one line per session, logged every 5 s to 5 min | `js/gpx-log.js` |

Only `locations` is on from the start; the others are switched on by their owner once there is something to draw. The `gpx` layer's tracks are kept in the browser's `localStorage` and never written into a shared URL: `?layers=gpx` only switches the layer on, showing whatever tracks the opening device has logged. A layer with one of these ids in another atlas is that atlas's own (`<atlas>-<id>`) and is not affected.

#### Feature Property Quick Filter

Selecting a feature in a marker popup's accordion (see `js/map-marker-manager.js`) lets you build a live Mapbox GL `filter` on that feature's layer directly from its own properties: clicking a property row selects it (also copying `key\tvalue` to the clipboard) and reveals **Replace Filter** / **Add To Filter** actions, which set or AND-combine an `["==", ["get", key], value]` condition onto the layer's `filter`.

- Opening a feature's details filters its layer down to just that one feature (via `inspect.id`) by default.
- The filter is written onto the layer's own config `filter` property (see Common Properties above), so it round-trips through `?layers=` exactly like `opacity` does — reload a shared link and the same filter is still applied.
- Closing the popup, or expanding a different feature, does **not** reset it — the filter is retained.
- The layer's filter from before it was touched is remembered and restored if the marker that applied the filter is later removed **while still unsaved** (never given a name/label). A saved marker's filter survives its own removal instead — by then it's a deliberate choice about the layer, not leftover marker state.

#### Categorical Raster Legends (`legendMap`)

A raster tile (`tms`, `wmts`, `wms`, `cog`) has no vector properties to inspect — the server (or `js/cog-tile-provider.js`) bakes a colormap into the tile's pixels before it ever reaches the browser. `legendMap` describes that colormap so the app can (1) draw a categorical swatch legend and (2) label the class under a click, without knowing anything about the source dataset's own value encoding beyond its rendered colors.

```json
"legendMap": [
  { "value": 10, "color": "#006400", "label": "Tree cover" },
  { "value": 20, "color": "#ffbb22", "label": "Shrubland" },
  { "value": 80, "color": "#0064c8", "label": "Permanent water bodies" }
]
```

| Field | Type | Notes |
|---|---|---|
| `value` | number \| string | The source dataset's own class code (e.g. an ESA WorldCover pixel value). Not read by the UI directly — carried through for reference/export. |
| `color` | string | CSS color (hex recommended) exactly matching the color the tile renders that class as. |
| `label` | string | Display name shown in the legend and in the click-inspect badge. |

#### HTML legends

A `legendImage` that starts with `<` is read as HTML and drawn in place of an image, so a legend can be a few lines of text and colour instead of a picture to host:

```json
"legendImage": "<div style=\"font-size:12px;color:#111\"><div style=\"font-weight:700;margin:0 0 4px\">Landslide Class</div><div style=\"display:flex;align-items:center;gap:6px;margin:2px 0\"><span style=\"display:inline-block;width:16px;height:16px;background:#2b83ba\"></span><span>Very Low</span></div></div>"
```

It is cleaned before it is shown (`js/legend-html.js`), because a layer config can come from a link or a remote atlas:
- Kept: `div`, `span`, `p`, `br`, `hr`, `b`/`strong`, `i`/`em`, `u`, `small`, `sub`, `sup`, headings, lists, tables, `a` and `img`.
- Attributes kept: `style`, `title`, `alt`, `width`, `height`, `colspan`, `rowspan`; `href` on links (http(s) or relative, opened in a new tab) and `src` on images (http(s), relative or a `data:image/` PNG, JPEG, GIF or WebP).
- Dropped: scripts, event handlers, iframes, `class` and `id`, `javascript:` URLs, and any style that uses `url()`, `@import`, `expression` or positioning (`position`, `top`, `left`, `right`, `bottom`, `z-index`).
- Draw it for a white background: the legend panel shows it on white, with dark text unless you set a colour.
- It is not used as the layer's thumbnail (give a `headerImage` for that), and in a map's click details it shows in full beside the class name, without the click-to-expand.

**Legend rendering**: `js/layer-legend.js` renders `legendMap` as a swatch-per-class list, taking priority over `legendImage` when both are present on a layer.

**Click inspection**: Mapbox GL JS's `Map#queryRasterValue()` only supports `raster-array` sources (a special numeric-tile format) — none of this app's raster types use it, since their tiles are plain colored images with the classification already applied server-side. Instead, `js/raster-pixel-inspector.js` reads the actual rendered pixel color at the clicked point via `WebGLRenderingContext#readPixels`. Only one composite color is sampled — the final blended pixel — so there's no way to tell which stacked layer actually painted it; `_inspectRasterPixel` (`js/map-marker-manager.js`) handles this by trying every active raster layer's own `legendMap` against that same sampled color, topmost layer first, and using whichever one's nearest class comes within a max-distance threshold. This means a legend-less overlay (e.g. a semi-transparent regional plan raster) sitting above a classified layer (e.g. ESA WorldCover) doesn't make the layer beneath it permanently uninspectable.

This click inspection isn't limited to layers that declare a `legendMap` — clicking **any** active `tms`/`wmts`/`wms`/`cog` layer with no vector feature under it samples the pixel and labels it. If no active layer's `legendMap` matches closely enough (or none has one), the raw color is shown as a `#rrggbb` hex string instead, attributed to the topmost active raster layer since that's the one actually visible at the click. This requires the map to be constructed with `preserveDrawingBuffer: true` (see `index.html`) — without it, the WebGL drawing buffer is cleared before it can be read back.

**Caveat**: the composited alpha only reflects the *final* canvas, not whether the topmost layer itself painted anything at this specific pixel. A raster with real per-pixel transparency (a cloud-masked mosaic, a georeferenced scan that doesn't cover the whole tile) reads back fully opaque wherever an opaque basemap or another raster sits beneath its own gaps — so its hex fallback there is actually reporting whatever's underneath, not its own (nonexistent) data at that point. There's no way to tell this apart from a genuinely opaque reading without sampling each layer in isolation, which this doesn't do.

If the inspected layer has a `legendImage`, it's shown (click-to-expand into a full-screen view) inside the click badge's expanded details alongside the class/color label — see `_buildLegendImageHTML`/`_showImageLightbox` in `js/map-marker-manager.js`.

Because the match works on the final composited pixel, a `legendMap` only reliably labels clicks while the color it's matching against hasn't been pulled too far off by another raster blended on top of it — a heavily opaque, uncorrelated layer stacked above can still shift the composite far enough that no legend matches and the click falls back to a hex color.

#### Atlas-level style and inspect defaults

A `style` and/or `inspect` object can be declared at the **atlas** level, alongside `name`, `layers`, etc. Every layer in the atlas inherits these as defaults, so identical styling does not have to be repeated on each layer.

An atlas may also declare a `stylePresets` dictionary — a named lookup that a layer opts into via `stylePreset: "<name>"`. Each preset entry may carry `style`, `inspect`, or both.

Resolution order (later wins, shallow-merged per top-level key):

1. Atlas-level `style` / `inspect`
2. Preset `style` / `inspect` (when the layer sets `stylePreset`)
3. Layer-level `style` / `inspect`

Setting `inspect: false`/`null` on a layer still disables interactivity (the inspect cascade is skipped). The merge is shallow — a layer's `style.line-color` replaces just that one key; a layer's `inspect.fields` replaces the entire array.

```json
{
  "name": "Environmental Approvals India",
  "style": {
    "line-color": "crimson",
    "line-width": 4,
    "fill-color": "crimson",
    "fill-opacity": 0.1
  },
  "inspect": {
    "id": "Proposal Number",
    "title": "Organization Name",
    "label": "Organization Name",
    "fields": ["Project Category", "Project Name", "Project Description"]
  },
  "stylePresets": {
    "highlighted": {
      "style": { "line-width": 8, "line-color": "#fbbf24" }
    }
  },
  "layers": [
    { "id": "approvals-goa",         "type": "vector", "url": "...", "sourceLayer": "projects_30" },
    { "id": "approvals-maharashtra", "type": "vector", "url": "...", "sourceLayer": "projects_27", "stylePreset": "highlighted" },
    { "id": "approvals-karnataka",   "type": "vector", "url": "...", "sourceLayer": "projects_29", "style": { "line-width": 6 } }
  ]
}
```

Goa renders with the atlas defaults, Maharashtra with the `highlighted` preset on top of the defaults, and Karnataka with the defaults plus a per-layer `line-width` override.

#### Attribution and license

A layer's `attribution` lists where its data comes from as parts separated by commas, in order:

1. the **original source** - the authority or author the data comes from;
2. then any **intermediaries** it came through - a georeferencer (MapWarper), a collector (Datameet), a tile service (Shortbread, OpenMapTiles) or a derived work - in order.

Write each part as a link where there is one, and leave out connecting words ("via", "Collected by", "Georeferenced using", "Source:"). Keep a `©` where the source holds copyright; any other license wording belongs in `license`, not in the attribution.

```json
{
  "id": "goa-bus-network",
  "attribution": "<a href='https://ktclgoa.com/gtfs/'>Kadamba Transport Corporation Limited GTFS updated Jan 2025</a>, <a href='https://commons.wikimedia.org/wiki/File:Goa_Bus_Network_Map_2025.png'>CC-BY Wikipedia/user:Planemad</a>",
  "license": "CC-BY"
}
```

The map console's Data Sources view (an atlas's maps by source, in atlas mode) nests maps by these parts in order: maps from one source sit under it, and under each intermediary in turn. `js/attribution.js` reads the older ways attributions were written into these parts.

#### Atlas-level `attribution`

An atlas may declare a top-level `attribution` (HTML allowed). It is the atlas's own credit, shown with its description when the atlas is opened in the map console's atlas picker, and the default attribution for every layer the atlas defines: a layer without an `attribution` of its own inherits the atlas's, while a layer that sets one keeps it. Layers referenced from another atlas keep the attribution of the atlas that defines them.

```json
{
  "name": "OpenStreetMap",
  "attribution": "<a href='https://www.openstreetmap.org/copyright'>© OpenStreetMap contributors</a>",
  "layers": [
    { "id": "food", "type": "overpass", "query": "..." },
    { "id": "openrailwaymap", "type": "tms", "url": "...", "attribution": "© OpenRailwayMap contributors" }
  ]
}
```

`food` is credited to OpenStreetMap contributors; `openrailwaymap` keeps its own credit.

#### Atlas `constants` — reusable values

An atlas can declare a `constants` dictionary and reference its entries elsewhere in the same file as `"$name"`. This keeps a palette (or any repeated width, expression, or array) defined once so layers that describe the same thing stay in sync.

- A reference is a string that is **exactly** `$name` — no interpolation inside longer strings (`"cost $a"` is left alone).
- A constant can be any JSON value (string, number, array, expression, object), and may itself reference other constants.
- References work anywhere in the atlas: `style`, `stylePresets`, `filter`, `inspect`, layer fields.
- An unknown `$name` is left as-is. A circular reference logs a warning and is left unresolved.
- Constants are scoped to the atlas file that declares them; they are not shared across atlases. Substitution happens when the config is loaded (files, remote `?atlas=<url>`, and inline `?atlas={...}` JSON).

```json
{
  "constants": {
    "commercial-color": "blue",
    "residential-color": "orange"
  },
  "layers": [
    {
      "id": "landuse",
      "type": "vector",
      "sourceLayer": "land",
      "style": {
        "fill-color": ["match", ["get", "kind"], "commercial", "$commercial-color", "residential", "$residential-color", "grey"]
      }
    },
    {
      "id": "pois",
      "type": "vector",
      "sourceLayer": "pois",
      "style": {
        "circle-color": ["case", ["has", "shop"], "$commercial-color", ["has", "amenity"], "$residential-color", "green"]
      }
    }
  ]
}
```

`config/osm.atlas.json` uses this to share one landuse palette between the `landuse` polygons and the `pois` points.

#### The style editor's tabs: Rules, categories and `*`

The **Advanced style** panel of the layer editor (`map-creator.html`, for a new layer or an existing one - see [One editor for adding and editing layers](#one-editor-for-adding-and-editing-layers)) is organised as tabs, so a layer with many properties doesn't need scrolling through all of them. Each tab is a filter over the style:

| Tab | Shows |
|---|---|
| **Rules** | The data filters the layer uses, then every branch of every data-driven property, consolidated into rules (below) |
| **Point** | Core marker appearance: `circle-color`, `circle-radius`, `circle-opacity`, `circle-stroke-color`, `circle-stroke-width` |
| **Line** | `line-*` |
| **Area** | `fill-*`, including `fill-pattern` hatches and `fill-extrusion-*` |
| **Label** | `text-*` |
| **Circle** | The other `circle-*` properties: blur, stroke opacity, translate, pitch |
| **Icon** | `icon-*` and `symbol-*` |
| **\*** | Every property: those no category claims first, then the sections above in that order, each property once |

A variant-prefixed key (`hatch/fill-pattern`) is grouped by the property it styles. Tab badges count what each holds. The panel opens on Rules when the style has any, on the one category in use if there is just one, and otherwise on `*`. Opening a property from anywhere else (a link in Rules) always switches to that property's own category tab, scrolls to it and highlights it. The layer creator's simple controls have matching **Circle** (stroke width, opacity, blur) and **Icon** (image name or URL, size, opacity) sections alongside Point, Line, Area and Label.

**Rules.** Data-driven styles spread their logic over many properties: `fill-color`, `line-color` and `line-width` may all match on `use_zones`. The Rules tab reads that per rule instead of per property. A rule is a set of conditions from `match` labels, `case` tests and `step` classes, nested to any depth and kept in the order they were nested; every distinct condition path found in any property is a row, and a final row collects the fallbacks. Each row draws a symbol from every property that applies to it (fill, hatch, outline, line, circle, label) and shows a count of the properties that define it. Opening a row shows its conditions (a test that isn't a recognised pattern is shown as JSON), the properties that define the rule - each editable in place, writing only that rule's branch - the properties that apply to every rule, and any overlay that doesn't apply to it. Clicking a property name opens it on its own tab. Because conditions are compared as expressions, a property that tests only `use_zones` lines up with a deeper `urban = true › use_zones = G1` rule: it contributes its `G1` branch there. Hover and selected branches are states, not rules, and properties that inherit from another (`"@fill-color"`) are shown read-only.

**Data filters.** The top of the Rules tab lists every filter limiting what the layer draws: the layer's own `filter` (features that fail it are not drawn) and each `<prefix>/filter` inside `style` (the overlay's properties apply only to matching features), each shown readably (`use_zones in G1, T1`), expandable to a JSON editor, removable, with a button to add a layer filter. Both the expression syntax and the legacy `["==", "field", value]` syntax are read. For `geojson`, `arcgis`, `overpass` and `js` layers the layer's `filter` is combined with an overlay's filter and any clustering exclusion, and edits made in the style editor are applied to the map as they are typed.

#### Inheriting a colour from another value

A `*-color` property in a layer's `style` can name another value to inherit instead of carrying its own. The reference is a string that is **exactly** one of:

| Reference | Inherits |
|---|---|
| `"$name"` | The atlas constant `name` (see [Atlas `constants`](#atlas-constants--reusable-values)) |
| `"@fill-color"` | Another property of the same layer. Keys with a variant prefix work too (`"@overlay/line-color"`) |
| `"@layer-id#fill-color"` | A property of another layer in the atlas |

The whole value is inherited, so `"line-color": "@fill-color"` gives the outline the same categorized or graduated mapping as the fill, including any hover / selected overrides it carries (see [Styling by data](#styling-by-data-categories-classes-and-interaction-states)). In the style editor (the layer editor's Advanced style panel) use the `link` button on a colour row; it lists the atlas constants, the layer's other colours and the colours of other layers, and **Detach** (switching the row to another mode) copies the inherited value in place.

```json
{
  "constants": { "zone-colors": ["match", ["to-string", ["get", "zone"]], "R", "#f59e0b", "C", "#3b82f6", "#9ca3af"] },
  "layers": [
    { "id": "zones", "type": "geojson", "url": "zones.geojson",
      "style": { "fill-color": "$zone-colors", "line-color": "@fill-color" } },
    { "id": "zone-labels", "type": "geojson", "url": "zone-points.geojson",
      "style": { "circle-color": "@zones#fill-color" } }
  ]
}
```

- References are resolved when the layer is drawn (and when its legend or thumbnail is drawn), against the layer's own style, the active atlas's `constants` and the live styles of other layers. The config itself keeps the reference, so it survives into `?layers=` and the layer editor.
- Constants in an atlas *file* are also substituted once when the file loads, so a `"$name"` written in a file reaches the layer already resolved. The `$name` form matters for layers added at runtime (inline `?layers=` JSON, the creator), which that load-time pass never sees. Constants come from the active atlas only.
- A reference that points at nothing, or loops back on itself, is dropped with a console warning and the layer uses its default for that property. An unknown `$name` is left as-is, like in an atlas file.
- Only `*-color` properties are resolved, so other strings (`text-field: "$5"`) are never touched.
- A change to a layer's style is picked up by layers that reference it the next time those layers are drawn; they are not repainted live.

#### Atlas-level `map` block

The `map` block holds the options handed to the GL renderer's `Map` constructor, merged over `config/_defaults.json`'s own `map` block.

| Field | Notes |
|---|---|
| `style` | Base style URL (`mapbox://styles/...` or any style URL), or `null` for no base map. **Omitted** inherits the instance's `index.atlas.json` style — which is not the same as `null`, see below. |
| `backgroundColor` | `null` style only — the color shown wherever no layer covers. Default `#e8e6e1`. |
| `glyphs`, `sprite` | `null` style only — override the Mapbox fontstack/icon endpoints the blank style points at. |
| `center`, `zoom`, `bearing`, `pitch`, `bounds` | Opening camera. A `#zoom/lat/lng` URL hash wins over these. |

##### `"style": null` — no base map

```json
"map": { "style": null, "backgroundColor": "#0b1b2b" }
```

Builds a minimal style in place of a base map: no sources, no layers but a background, plus the Mapbox glyphs and sprite so `text-font` and `icon-image` still resolve.

Use it when the atlas draws **everything** from its own `layers` — an OpenStreetMap vector atlas, a satellite-only atlas. Without it such an atlas inherits the host instance's full Mapbox style and pays for all of it with nothing to show: a ~130KB style JSON, four tileset lookups plus their tiles, and ~200 style layers compiled every frame. A tileset the atlas *does* use (`mapbox.satellite`, say) ends up loaded twice, once from each side.

**Omitting `style` is not the same as setting it to `null`.** Omitted means "unset, inherit from the instance"; `null` means "no base map". Every ordinary atlas (`goa`, `india`, …) omits it and inherits.

The strings `"blank"`, `"none"` and `"empty"` do the same thing as `null`. Prefer them anywhere a null might get eaten — some config generators and JSON editors drop null-valued keys, which would silently turn "no base map" back into "inherit the 130KB one" with nothing to notice.

Layer ordering is unaffected — the `bottom`/`middle`/`top` anchors come from `MapUtils.initializeSlotLayers`, not from the style.

**Caveat:** `style` and `raster-style-layer` layers only toggle layers a base style already defines, so they do nothing over a blank one. Toggling such a layer logs a warning naming the missing `source-layer`. Everything else — `vector`, `tms`, `geojson`, … — brings its own source and is unaffected.

#### Atlas-level `markers` and `routes`

An atlas can ship its own pins and the routes between them, such as a heritage walk, the stops on a field survey, or the offices a guide refers to. They dock under the map console as its Explore list, next to any pins the visitor adds.

Both keys are the JSON form of the URL shorthand. A config entry and a [`?markers=`](#markers) / [`route-<rid>:`](#dynamic-layer-shortcuts) entry carry the same fields, so the app can write either one from the same pins.

```json
{
  "name": "Panjim Heritage Walk",
  "markers": [
    { "id": "church", "coordinates": [73.8301, 15.4986], "name": "Our Lady of the Immaculate Conception", "pinned": true },
    { "id": "fontainhas", "coordinates": [73.8341, 15.4971], "name": "Fontainhas", "description": "Latin quarter of old Panjim" },
    { "id": "market", "coordinates": [73.8278, 15.4989], "name": "Panjim Market" }
  ],
  "routes": [
    { "id": "walk", "waypoints": ["church", "fontainhas", "market"], "service": "mapbox", "profile": "walking", "color": "#f59e0b" }
  ],
  "layers": [ … ]
}
```

**`markers`**

| Field | Type | Notes |
|---|---|---|
| `id` | string | Required. Same rules as a [`markers`](#markers) id, and unique within the atlas. Routes refer to the marker by this id. |
| `coordinates` | `[lng, lat]` | Required. The point the marker describes. On load it is re-queried as if clicked, the same as a URL marker, so the panel shows whatever features sit there. |
| `name` | string | Optional. The panel title. No escaping is needed here, but avoid `,` `(` `)`: a pin written back to the URL can't carry them (see [`markers`](#markers)). |
| `description` | string | Optional. A line of text under the name. Same character limits as `name`. |
| `pinned` | boolean | Optional. Opens the panel expanded. Same as `@pin`. |
| `offset` | `[dx, dy]` | Optional. The panel's pixel offset from its point. Same as `@<dx>x<dy>`. |

**`routes`**

| Field | Type | Notes |
|---|---|---|
| `id` | string | Required. The route id, the `<rid>` in `route-<rid>:`. |
| `waypoints` | string[] | Required. Two or more marker ids, start first and destination last. Each id must be in this atlas's `markers`. If one is missing, the route is dropped with a console warning, the same as in the URL. |
| `service` | string | Optional. A key of `ROUTING_ENGINES` in `js/search/directions-router.js`. Defaults to `mapbox`. |
| `profile` | string | Optional. A profile the service offers, such as `driving`, `walking` or `cycling`. Falls back to the service default. |
| `color` | string | Optional. A hex color for the route line and its waypoint badges. |

The example above is equivalent to this URL:

```
?markers=church(73.8301,15.4986,Our%20Lady%20of%20the%20Immaculate%20Conception,@pin),fontainhas(73.8341,15.4971,Fontainhas,Latin%20quarter%20of%20old%20Panjim),market(73.8278,15.4989,Panjim%20Market)&layers=route-walk:mapbox-walking(church,fontainhas,market,%23f59e0b)
```

**Precedence.** These keys work like `initiallyChecked`: they set what the atlas opens with.
- A `?markers=` param replaces the atlas's `markers` for that visit.
- A `?layers=` param replaces its `routes` along with the rest of the layer list.
- Without either param the atlas's own pins and routes load. They are not written back into the URL unless the visitor moves, renames or removes one, so a plain atlas link stays short.
- Switching to the atlas from the console's Find loads them too. Routes are layers resolved when the page loads, so the page reopens once on the new atlas with its pins in `?markers=` and its routes ahead of the other layers in `?layers=`. It doesn't reopen when the link already carries pins or routes, which take precedence as above.

**Locations.** Every marker on the map is a location in the [`locations`](#reserved-layer-ids) layer, saved places and the stops of routes alike. Each is drawn as a pin: click it to open its panel and centre the map on it, drag it to move it. Opening a saved location's panel from the dock column centres the map on it too. Clicking the pin of a location nobody saved - the one a click on the map leaves - removes it. A location keeps its own colour whatever routes stop at it; while a route's card is open or pointed at, the locations it stops at are drawn as the card's diagram draws its stops - numbered discs in the route's colour, outlined in black while pointed at or selected, in step with the diagram. The open card's diagram edits the route: drag a stop to reorder it, × takes it off, and under it **Add a stop** lists the other saved locations - click one to make it the last stop, or drag it onto a stop to put it there (`js/console/route-add-stops.js`). A click on the map adds a new stop while the card is open - in Find it is saved as a stop for good and Find stays on the card, until you close the card, switch tab or close Find - and a location's pin dropped on the diagram or on the route's line joins the route there and springs back to where it was (`js/location-pin-drop.js`). Picking a stop in the diagram (or from a location's route badge) draws yellow rings round it on the map, under the pins: 250 metres, labelled from zoom 17, and 50 and 100 metres from zoom 18 (`js/route-stop-rings.js`). Dropping one docked location on another makes a route between them and opens its card. A new stop - from a map click, a drag on the route's line, or the route's own end - is named from its address, as saving a location is, once the Nominatim lookup returns (`nameStopFromAddress` in `js/map-marker-manager.js`), rather than keeping a serial number that reads like the route's stop numbers; the route's link is rewritten with the new id. Moving a location that routes stop at re-routes all of them, after a pause of 100 ms for each route while the drag runs, and at once on release if a route isn't yet drawn through the final position (`moveLocation` in `js/search/route-store.js`). The pins are `js/location-pins.js`. A pin is outlined in black while it is pointed at or selected, and while its row in Find's Locations list is pointed at or chosen. A route's badge on the map is outlined the same way while it or the route's card is pointed at, or while the card is open (`setActiveRouteBadge` in `js/search/route-badge.js`, drawn by the `badgeactive/` pass of the route style).

**Saving locations.** Saving a location (naming it, or pinning its panel open) adds it to the console's Locations list (the pin button beside the atlas button, with its count). A location that routes stop at has a badge for each route, and clicking a badge opens that route's card in Routes with the stop highlighted in its diagram and ringed on the map (`js/console/location-routes.js`). **Share** on the list opens two places to keep the locations (`js/console/share-locations.js`):
- **Share link.** The locations are already in `?markers=` and the routes in `?layers=`. Copy the link to share it. Nothing outside the browser changes.
- **Atlas config.** The `markers` and `routes` JSON for every location and route the link carries, one per line, with a **Copy** button. Paste it at the top level of the atlas file, such as `config/goa.atlas.json`, in place of any `markers`/`routes` already there, and open a pull request. Once merged, the locations show for everyone who opens that atlas.

The conversion both ways is `js/atlas-pins.js`: `atlasMarkersParam()` / `atlasRouteShorthands()` on load (called from `js/map-init.js`; `js/url-manager.js` reads the result as `window.amche.atlasMarkersParam` when there is no `?markers=`), and `atlasPinsJson()` for the save page.

#### Child atlases

An atlas can have child atlases: a top-level `atlases` array of short ids, each loaded from `config/<id>.atlas.json` along with the atlas that lists it (the same as the array in `config/index.atlas.json`, which only needs the top-level atlases). `config/goa.atlas.json` has `"atlases": ["panaji"]`, and `config/panaji.atlas.json` holds the Panaji maps.

```json
{ "name": "Goa", "atlases": ["panaji"], "layers": [ … ] }
```

- A child is an atlas like any other: `?atlas=panaji` opens it, and it appears in the atlas list. Its layers are registered under its own id, so a layer written `panaji-footpath-survey` in `config/panaji.atlas.json` is `panaji-footpath-survey`, not `goa-panaji-footpath-survey`.
- To open with a map of another atlas on, refer to it by that atlas's id prefix: `{ "id": "goa-notified-odp", "initiallyChecked": true }`.
- A child is never suggested by the "you are inside this atlas" detection - its parent is, so panning around Panaji does not switch away from Goa.
- In the footer, the parent's tab is shown just before the child's tab while the child is the current atlas; double-clicking any atlas tab makes it the current atlas (`?atlas=`). See [`footer`](#footer).
- Registry: `layerRegistry.getAtlasParent(id)` and `getAtlasChildren(id)`.

#### Atlas places (pins in the atlas `geojson`)

An atlas can list places worth jumping to - the major towns of a region, the offices a guide refers to - as **Point features in its top-level `geojson`**, next to the polygon that gives its extent. They are not on the map until picked: they appear in the footer's **Locations** row while that atlas's tab is selected, after any locations from the URL (`?markers=`) or the atlas's own [`markers`](#atlas-level-markers-and-routes), and clicking one flies to it and drops a saved location there, which then opens as any location does.

```json
"geojson": {
  "type": "FeatureCollection",
  "features": [
    { "type": "Feature", "properties": {}, "geometry": { "type": "Polygon", "coordinates": [[ … ]] } },
    { "type": "Feature", "properties": { "name": "Panaji", "url": "layers=panaji-footpath-survey,panaji-tree-survey#15.5/15.4909/73.8278" }, "geometry": { "type": "Point", "coordinates": [73.8278, 15.4909] } },
    { "type": "Feature", "properties": { "name": "Margao", "zoom": 15 }, "geometry": { "type": "Point", "coordinates": [73.95, 15.27] } }
  ]
}
```

| Property | Type | Notes |
|---|---|---|
| `name` | string | Required. The label of the tab and of the saved location. A Point without one is ignored. |
| `id` | string | Optional. The location's id in `?markers=`; defaults to `name` with spaces as `_`. Same character rules as a [`markers`](#markers) id. |
| `description` | string | Optional. A line of text describing the place. |
| `zoom` | number | Optional. The zoom to fly to; never lower than the current zoom. Default 14. Ignored when `bbox` is set. |
| `bbox` | string | Optional. `west,south,east,north`. The map fits this box instead of flying to `zoom`. |
| `url` | string | Optional. A saved view for the place - see below. |

**`url`.** Either an app link or any other link:
- **App link** - a query string such as `layers=plots,panaji-drone-survey-2024`, with or without a leading `?` or `&`, optionally ending in a camera hash `#zoom/lat/lng[/bearing[/pitch]]`; or a full link to this app (same host, or `amche.in`). It *extends* what is on the map and never takes anything away: layers that are off are switched on, layers already on stay as they are, and a layer entry with changes of its own, such as `{"id":"plots","opacity":0.5}` (see [`layers`](#layers)), is added with them. Also read: [`markers`](#markers) (added if no location has that id yet; they are drawn on the map only, with no tab in the Locations row, and are removed again when another location is selected) and [`terrain`](#terrain). Other parameters are ignored. The camera hash replaces `zoom`/`bbox`.
- **Another atlas** - a link with `atlas=` other than the current atlas is just opened, in this tab, like any other link.
- **Any other link** (`https://…` on another host) opens in a new tab.

When an app link has `markers`, those are drawn instead of a location on the point itself, so the place stays in the row and picking it again re-applies the view.

**Address.** Picking a place rewrites the camera hash to the place's name as a slug, `#panaji`, `#butani-slope` (lowercase, non-letters to `-`), once the camera has arrived - until the map is moved, when Mapbox's own position hash takes over again. A link such as `?atlas=goa#panaji` opens the atlas and selects that place. Because `#name` is also how a map is linked (`#plots` opens that map), a map with the same id as a place wins; give places names that aren't map ids.

**Undoing.** The maps a place's view switched on are switched off again, and its `markers` removed, when another location is selected. Changes of terrain and customised maps stay.

- Points are skipped when the atlas's extent is worked out from the polygon, so they may lie anywhere.
- A place already on the map as a location (same id) is not listed again.
- The row shows the places of the selected atlas tab, so switching tabs swaps them; locations from the URL stay in the row whichever tab is selected.
- Code: `js/footer/atlas-places.js`. Needs the footer ([`footer`](#footer)); `markers` remain the way to load pins on the map at start.

#### Route networks in a Google Sheet

The same locations and routes can live in a Google Sheet: a `locations` tab (`id`, `name`, `lng`, `lat`, `description`, `pinned`) and a `routes` tab (`id`, `name`, `profile`, `service`, `color`, `locations`, the location ids in travel order), each row with optional `version` / `updated_at` columns that an owner-deployed Apps Script maintains. Each location row is one `?markers=` entry and each route row one `route-<rid>:` entry, so the sheet's formulas can build an amche link for every route and for the whole network. A sheet is read as a layer of `"type": "routes"`:

```json
{ "id": "goa-cycle-network", "title": "Goa cycle network", "type": "routes",
  "url": "https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit",
  "locationsGid": "0", "routesGid": "123456789",
  "saveUrl": "https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec" }
```

Edits are written back through the Apps Script with per-row conflict checks: a row changed in the sheet since the user started editing is never overwritten, and has to be inserted as a new row or discarded. The sheet layout, link formulas, the complete script, deployment and CSV/GeoJSON round trips are in [docs/route-sheets.md](route-sheets.md). The modules are `js/route-sheet-format.js` (rows, links, CSV and GeoJSON conversion) and `js/route-sheet-sync.js` (reading, saving and conflicts). See [`routes`](#routes--route-network-in-a-google-sheet) for the layer type.

#### Inspect Configuration

```json
"inspect": {
  "id": "osm_id",
  "title": "Name",
  "label": "name",
  "fields": ["iata", "icao", "aerodrome"]
}
```

- `id` — property used as the feature's stable identifier (also promoted to `feature.id` for state).
- `title` — header text for the popup.
- `label` — property whose value is shown as the popup heading.
- `fields` — properties listed in the popup body.
- `onClick` — name of a handler function exported from `config/{atlas}.js`'s `handlers` object. Called as `handler({ feature, layerId, layerConfig, map, lngLat })` and must return an HTML string (may include `<script>` tags, which are extracted and executed) appended into the popup. See `config/goa.js` (`getBhunakshaInfo`) and `config/mapillary.js` (`openMapillaryViewer`) for examples.

#### Styling by data: categories, classes and interaction states

Any colour or number in `style` can be driven by a feature property. The **Advanced style** panel of the layer editor (`map-creator.html`) does this: each colour/number row has `value`, `by data` and `{ }` (JSON) modes, and `by data` offers **Single**, **Categorized** and **Graduated**, plus **hover** and **selected** overrides and a fallback. Values and class breaks are computed from the features the map has loaded for the layer (the creator uses the file's own data for uploads). The editor writes ordinary Mapbox expressions, so the result is plain JSON that can also be written by hand:

| Mode | Expression written |
|---|---|
| Categorized | `["match", ["to-string", ["get", "use"]], "Park", "#16a34a", "Road", "#6b7280", "#9ca3af"]` — the last value is the fallback for any other value |
| Graduated, classes | `["case", ["==", ["typeof", ["get", "area"]], "number"], ["step", ["get", "area"], "#fef3c7", 10, "#f59e0b", 50, "#b45309"], "#9ca3af"]` — one output per class |
| Graduated, continuous | the same `case` wrapper around `["interpolate", ["linear"], ["get", "area"], 0, "#fef3c7", 100, "#b45309"]` |
| Hover / selected | `["case", ["boolean", ["feature-state", "selected"], false], "#ff0", ["boolean", ["feature-state", "hover"], false], "#fa0", <base>]` |

The fallback of a graduated expression applies to features whose value is missing or not a JSON number (a numeric string such as `"12"` is not classed). Categories compare as text, so numeric and text fields behave alike.

Hover and selected highlights normally come from `config/_defaults.json`. A value that carries its own `feature-state` branches, like the last row above, replaces that default highlight for the property; a value without them keeps it, with the data-driven expression slotted into its fallback. Numeric properties work the same way (`circle-radius`, `line-width`, `fill-opacity`, ...), with numbers in place of colours. Layout properties such as `text-size` can be data-driven but cannot take hover/selected overrides, because Mapbox GL rejects `feature-state` in layout expressions.

#### Multi-pass style variants

A `style` object may contain prefixed keys of the form `<variant>/<property>` (e.g. `"overlay/line-width": 2`). Each unique prefix creates an **additional map layer** from the same source — useful for multi-pass cartography like cased roads or shadow + halo text.

- **Supported on**: `vector`, `geojson`, `csv` (any type that renders its `style` via the GL paint/layout pipeline).
- **Sharing**: all variants share one source, one `filter`, one `sourceLayer`, and the same `minzoom`/`maxzoom`.
- **Defaults**: only the base (unprefixed) variant inherits from `_defaults.json`. Secondary variants render exactly the properties you supply.
- **Render order**: variants are rendered in the **reverse** of the order their keys are encountered, so the variant whose last key appears earliest in the JSON ends up **on top**. A simple way to read it: in the JSON, write the topmost layer first.

Example — a cased line (white centerline over a purple casing):

```json
{
  "id": "admin-boundaries",
  "type": "vector",
  "sourceLayer": "admin",
  "style": {
    "overlay/line-color": "white",
    "overlay/line-width": 2,
    "line-color": "purple",
    "line-width": ["interpolate", ["linear"], ["zoom"], 3, 4, 10, 8]
  }
}
```

This produces two line layers from the single `admin` source-layer: the wider purple line is added first (bottom), then the narrower white `overlay` line on top. Toggling the layer in the UI shows/hides both passes together.

#### Custom Cartography

A layer's `style` object is merged on top of the per-type defaults in [`config/_defaults.json`](../config/_defaults.json) → `layer.style.<type>`. Only the keys you set are overridden — everything else (hover/selected feature-state, zoom interpolations, text halos, circle strokes) is inherited. Set a property to `null` to remove an inherited default entirely.

The defaults define behavior for three feature states that you should preserve when overriding paints:

- **`hover`** — set on the feature the cursor is over.
- **`selected`** — set on features picked via click or the `?selected=` URL parameter.
- Neither state — the resting style.

If you write a flat `"fill-color": "crimson"`, you lose the yellow hover/selected highlight that ships in `_defaults.json`. To keep interactivity, wrap your color in the same `case` pattern the defaults use:

```json
"fill-color": [
  "case",
  ["boolean", ["feature-state", "selected"], false], "rgba(255, 255, 0, 0.5)",
  ["boolean", ["feature-state", "hover"], false],    "rgba(255, 255, 0, 0.8)",
  "crimson"
]
```

##### Targeting fill styles by geometry type (mixed line + polygon layers)

When a single source carries both `LineString` and `Polygon` features (common in OSM, cadastral, and Overpass data), an unconditional `fill-color` paints a colored rectangle behind every linear feature's bounding box. Gate the fill on `geometry-type` so it only renders on polygons, and drop opacity to `0` on everything else:

```json
"style": {
  "fill-color": [
    "case",
    ["==", ["geometry-type"], "Polygon"], "crimson",
    "transparent"
  ],
  "fill-opacity": [
    "case",
    ["==", ["geometry-type"], "Polygon"], 0.1,
    0
  ],
  "line-color": "crimson",
  "line-width": 2
}
```

Lines render through the `line-*` paint properties as usual; the geometry-type guard only suppresses the spurious polygon fill on linear features.

##### Common style recipes

- **Choropleth fill** — drive `fill-color` off a property with `interpolate` or `step`:
  ```json
  "fill-color": ["interpolate", ["linear"], ["get", "population"],
    0, "#fee5d9", 10000, "#fcae91", 100000, "#fb6a4a", 1000000, "#a50f15"]
  ```
- **Data-driven circle radius** (CSV / point GeoJSON):
  ```json
  "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 3, 16, 12],
  "circle-color": ["case", [">", ["get", "Capacity"], 500], "#e11d48", "#3887be"]
  ```
- **Labels from a property** — override just the text field, keep the default halo/size cascade:
  ```json
  "text-field": ["to-string", ["get", "survey_no"]]
  ```
- **Remove a default** — pass `null` to drop an inherited property entirely:
  ```json
  "text-halo-color": null
  ```

---

### `style` — Mapbox style layer toggle

Toggle the visibility of layers already present in the base Mapbox style (e.g. Mapbox Streets sublayers). Selects target sublayers by `source-layer`.

| Field | Notes |
|---|---|
| `layers` | Array of `{ title, sourceLayer }` selecting which style sublayers this group controls. **Required.** |

```json
{
  "id": "mapbox-streets",
  "type": "style",
  "title": "Mapbox Streets",
  "description": "Detailed street-level data from Mapbox Streets vector tiles.",
  "attribution": "© Mapbox © OpenStreetMap contributors",
  "layers": [
    { "title": "Hillshade", "sourceLayer": "hillshade" },
    { "title": "Places Labels", "sourceLayer": "place_label" }
  ]
}
```

### `vector` — Vector tile source

Mapbox Vector Tiles (`.pbf` / `.mvt`) or a single-file [PMTiles](https://docs.protomaps.com/pmtiles/) archive. Renders as fill / line / circle / symbol layers driven by the `style` object.

| Field | Notes |
|---|---|
| `url` | XYZ template `https://.../{z}/{x}/{y}.pbf`, `mapbox://tileset.id`, **or** a `https://.../file.pmtiles` URL. PMTiles are read with HTTP range requests through `js/pmtiles-tile-provider.js` (Mapbox GL JS TileProvider API) under Mapbox, or the `pmtiles://` protocol via `maplibregl.addProtocol` under MapLibre (pmtiles library from jsDelivr); the server must support `Range` and CORS. Zoom range defaults to the archive header. **Required.** |
| `sourceLayer` | Name of the source-layer inside the tile. **Required.** |
| `minzoom`, `maxzoom` | Vector tile zoom range. |
| `proxyUrl`, `proxyReferer` | Routes XYZ tile requests through a CORS proxy (same semantics as `tms`). Not applied to `mapbox://` or PMTiles URLs. |
| `inspect` | Popup configuration (see common properties). |
| `timeProperty` | Name of a numeric (epoch ms) feature property. When set, the [`TimeControl`](#adding-a-new-url-parameter) clock control filters the layer client-side to `<= ` the control's selected date via `map.setFilter` — features are hidden once their `timeProperty` value is after the selected date. Unlike `urlTimeParam` (below), no tiles are re-requested. See `config/mapillary.atlas.json`'s `mapillary-coverage` layer (`timeProperty: "captured_at"`). |

```json
{
  "id": "tngis_tn_cadastrals",
  "type": "vector",
  "title": "Tamil Nadu Cadastrals",
  "url": "https://indianopenmaps.com/not-so-open/cadastrals/tamil-nadu/tngis/{z}/{x}/{y}.pbf",
  "sourceLayer": "TNGIS_TN_Cadastrals",
  "minzoom": 0,
  "maxzoom": 14,
  "inspect": { "id": "id", "title": "Plot", "label": "survey_no" }
}
```

PMTiles example (Overture Maps buildings, see `config/world.atlas.json`):

```json
{
  "id": "overture-buildings",
  "type": "vector",
  "title": "Overture Buildings",
  "url": "https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com/tiles/2026-09-23.1/buildings.pmtiles",
  "sourceLayer": "building",
  "maxzoom": 14
}
```

Pasting a `.pmtiles` link into the Map Maker (`js/pmtiles-source.js`) reads the archive header and metadata: MVT archives become `vector` layers (source layers and inspect fields from `vector_layers`), image archives become [`tms`](#tms--raster-xyz-tile-service) layers. Both take their zoom range and `bbox` from the header.

### `tms` — Raster XYZ tile service

Standard raster tile services (`/{z}/{x}/{y}.png|.jpg`). Supports an optional proxy for CORS / referer-restricted sources.

| Field | Notes |
|---|---|
| `url` | XYZ template, `mapbox://...`, **or** a `https://.../file.pmtiles` raster archive (PNG / JPEG / WebP / AVIF tiles), read the same way as [vector PMTiles](#vector--vector-tile-source). **Required.** |
| `scheme` | `xyz` (default) or `tms` (Y-axis flipped). |
| `tileSize` | Default `256`. |
| `maplibre` | Fields that replace the layer's own when the page runs MapLibre (`?renderer=maplibre`), e.g. `{ "url": "https://...", "attribution": "..." }`. `mapbox://` tiles are covered by Mapbox GL JS map loads but billed per tile under MapLibre, so `mapbox-satellite` uses this to load MapTiler imagery there. |
| `proxyUrl`, `proxyReferer` | Wraps the tile URL through a CORS proxy with the given Referer header. |
| `urlTimeParam` | Template such as `TIME={time}` for time-aware sources (see NASA GIBS atlas). |
| `geojson` | Inline GeoJSON drawn as a `simplestyle-spec` overlay on top of the raster. |
| `colorKey` | `{ "color": "#ffffff", "alpha": 0, "tolerance": 0.1 }` turns pixels near `color` (largest per-channel difference ≤ `tolerance`, 0–1) to `alpha` opacity, keeping every other pixel as it is - e.g. the paper of a scanned map. Tiles are keyed in the browser by `js/color-key-tile-provider.js` (Mapbox GL JS TileProvider), so the tile server must allow CORS. Also on `wms` and `wmts`; not on `mapbox://` or PMTiles URLs. Set from Image Adjustments in the layer editor and the console's layer details. |
| `recolor` | `{ "grayscale": true, "invert": true }` redraws the pixels (after `colorKey`) in greys and/or as a negative - e.g. a scanned map's black lines turned white over a dark basemap. Same tile provider and layer types as `colorKey`. |

```json
{
  "id": "dp-2034",
  "type": "tms",
  "title": "BMC T Ward - 2034 DP",
  "url": "https://mapwarper.net/maps/tile/34909/{z}/{x}/{y}.png",
  "attribution": "<a href='https://mapwarper.net/maps/34909'>Map Warper</a>"
}
```

#### Microsoft Planetary Computer support

Pasting a tile URL copied from the [Microsoft Planetary Computer](https://planetarycomputer.microsoft.com/docs/reference/stac/) data API resolves to a `tms` layer automatically — no need to hand-build the `{z}/{x}/{y}` template or figure out attribution yourself. Resolution lives in `js/planetary-computer-api.js`'s `PlanetaryComputerAPI`, wired into `js/layer-source-resolver.js` the same way as the other services above.

**Recognized input:** any `https://planetarycomputer.microsoft.com/api/data/v1/{item|collection|mosaic}/tiles/...` URL — e.g. a concrete single-tile link copied out of the browser while previewing a STAC item, with `collection`/`item`/`assets`/`rescale`/`colormap_name`/etc. as query params:

```
https://planetarycomputer.microsoft.com/api/data/v1/item/tiles/WebMercatorQuad/11/1480/949@2x?collection=landsat-c2-l2&item=LC08_L2SP_142051_20260825_02_T1&format=png&assets=lwir11&rescale=44000,50500&colormap_name=inferno
```

- The concrete `/{z}/{x}/{y}` (and any `@2x`/`@3x`/`@4x` retina suffix on the y segment) is converted to a template; every other query param (`format`, `assets`, `rescale`, `colormap_name`, ...) is passed through unchanged.
- **Title/description**: best-effort fetches the STAC item at `collection`+`item` from the Planetary Computer's own STAC API to prefix the title with its capture date and name it after the collection + first asset (e.g. `[2026-08-25] Landsat C2 L2 (Lwir11)`); a failed or missing fetch still resolves the layer, just without those extras.
- **Attribution** links to the matching `https://planetarycomputer.microsoft.com/explore?collection=...&item=...` Explorer page.

### `wmts` — Web Map Tile Service

OGC WMTS endpoints. The `TileMatrix={z}` / `TileCol={x}` / `TileRow={y}` placeholders in the URL are converted to XYZ. The application defaults to requesting `GoogleMapsCompatible_Level9` tilematrixset (EPSG:3857) when possible.

| Field | Notes |
|---|---|
| `url` | WMTS GetTile URL with `TileMatrix={z}`, `TileCol={x}`, `TileRow={y}` placeholders. **Required.** |
| `tileSize` | Default `256`. |
| `forceWebMercator` | Override the EPSG:4326 → EPSG:3857 auto-conversion heuristic. |
| `urlTimeParam` | Template such as `TIME={time}` for time-aware layers. |

```json
{
  "id": "modis-terra-truecolor",
  "type": "wmts",
  "title": "MODIS Terra True Color",
  "url": "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?layer=MODIS_Terra_CorrectedReflectance_TrueColor&style=default&tilematrixset=GoogleMapsCompatible_Level9&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image%2Fjpeg&TileMatrix={z}&TileCol={x}&TileRow={y}",
  "urlTimeParam": "TIME={time}",
  "attribution": "NASA GIBS"
}
```

### `wms` — Web Map Service

OGC WMS endpoints. Converted to Mapbox raster tile requests with `{bbox-epsg-3857}` / `{bbox-epsg-4326}` placeholders.

| Field | Notes |
|---|---|
| `url` | WMS `GetMap` URL with `LAYERS`, `FORMAT`, etc. The bbox parameter is added/replaced automatically. **Required.** |
| `srs` | Force a specific CRS (e.g. `EPSG:4326`). Auto-detected from URL otherwise. |
| `tileSize` | Default `256`. |
| `proxyUrl`, `proxyReferer` | CORS / referer proxy (same semantics as `tms`). |
| `urlTimeParam` | Template such as `TIME={time}`. |

```json
{
  "id": "gsi-nlsm",
  "type": "wms",
  "title": "Landslide Susceptibility",
  "url": "https://bhukosh.gsi.gov.in/arcgis/services/Landslide/NLSM/MapServer/WMSServer?SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=0,2,5&FORMAT=image%2Fpng&CRS=EPSG%3A3857&TRANSPARENT=TRUE",
  "maxzoom": 12,
  "attribution": "Geological Survey of India"
}
```

### `gee-app` — Google Earth Engine app

Renders a layer from a public Earth Engine app (`https://<user>.users.earthengine.app/view/<app>`) without any Earth Engine credentials on the client. The app's own script is run on the amche proxy (`server/gee-app/`), which reads the app's token, evaluates the script with a stubbed `ui` and returns tile URLs. The map itself is an ordinary raster layer (`tms` code path); tiles are served by the proxy (`/gee-app/tile/{z}/{x}/{y}`), which attaches the Earth Engine bearer token.

| Field | Required | Notes |
|---|---|---|
| `type` | yes | `"gee-app"` |
| `url` | yes | The app link. Only `https://*.users.earthengine.app/view/<name>` is accepted. |
| `palette` | no | Two or more hex colors that replace the app's own color ramp for the layer (the proxy re-runs the app with its `visualize` palette swapped, so values map exactly, not by pixel color). Set from the Colors pickers in Options. An app's HTML legend keeps the original colors. |
| `params` | no | Values for the app's dropdowns (`ui.Select`), keyed by the heading label above the control (case-insensitive) or its 0-based index. Value may be the item's value or its label. Unset controls keep the app's defaults. |
| `layer` | no | Which of the app's map layers to show: its name or index in `map.layers()`. Default: the first visible layer (the data layer in most apps). |
| `opacity`, `attribution`, `minzoom`, `maxzoom` | no | As for [`tms`](#tms--raster-xyz-tile-service). |

```json
{
  "id": "bioclim-india",
  "type": "gee-app",
  "title": "Bioclimatic Atlas of India",
  "url": "https://hydrosense.users.earthengine.app/view/bioclim-atlas-india",
  "params": { "Time Period": "Mean", "Bioclimatic Variable": "b12" },
  "opacity": 0.8,
  "legendImage": "<div>…</div>"
}
```

Pasting an app link into the Map Maker creates this config. To list an app's controls and layers, open `https://amche-atlas-production.up.railway.app/gee-app/describe?url=<app url>` — the JSON has `controls` (label, items, current value) and `layers`.

**Picking options:** the layer's details page in Find has an Options section with one dropdown per control the app offers (variable, time period, boundaries...). Changing one writes the layer's `params` (so it travels in the link) and points the tiles at the app's output for it, without reloading the layer; the layer's title follows the app's own layer name unless you renamed it. A control that only changes other layers of the app (such as its boundaries) has no visible effect on this one.

**Recoloring:** the Options section starts with two color pickers over a gradient bar (the first and last colors of the app's ramp). Picking colors writes `palette` and reloads the tiles with the new gradient; Reset restores the app's colors. `GET /gee-app/describe` accepts `palette=` (JSON array).

**Inspecting values:** a click on the map runs the app's own `map.onClick` handler on the proxy (`GET /gee-app/click?url=&lng=&lat=&params=`) with the layer's `params` applied, waits for its `evaluate()` calls, and shows whatever the handler wrote into the app's panels - labels as lines, rows of labels in a horizontal panel as a table (bold labels stay bold) - in the marker's details, under the layer's title. For the Bioclim app that is the coordinates, state, district, period and the point / district / state table. Apps without a click handler show nothing.

**Limits:**
- Only what the app does at start-up, in `ui.Select` `onChange` handlers and in its `map.onClick` handler is reproduced; sliders, buttons, charts and other widgets are ignored, and each layer is a single raster. A click takes a few seconds (the handler runs Earth Engine reductions).
- The server runs the app owner's script (`node:vm`, 8 s timeout, no `require` except the app's own modules). Only `*.users.earthengine.app` hosts are accepted, but `vm` is not a hard sandbox: keep the proxy free of secrets.
- The app token lasts about an hour; the proxy refreshes it automatically. The app must be public and its assets readable by the app's service account.
- `server/README.md` lists the proxy endpoints.

### `cog` — Cloud Optimized GeoTIFF

A single COG `.tif` served over HTTP. Reads the COG's overview pyramid via HTTP range requests using the Mapbox GL JS 3.23+ [`TileProvider`](https://github.com/mapbox/mapbox-gl-js/commit/2a50e9fa34b7583007c0d752ec76e9a2d028ecb1) API. The actual range-request logic lives in `js/cog-tile-provider.js` (which depends on `geotiff.js` via CDN ESM).

| Field | Notes |
|---|---|
| `url` | Direct URL to the `.tif` file. **Required.** The server **must** support HTTP Range requests (`Accept-Ranges: bytes`) and CORS. |
| `tileSize` | Default `256`. |

**Requirements on the COG:**
- Properly tiled with internal overviews (use `gdal_translate -of COG` or `rio cogeo create`).
- CRS in EPSG:3857 (web mercator) **or** EPSG:4326. Other CRSes will be misregistered.
- Pixel data must be 8-bit RGB, RGBA, or single-band grayscale — JPEG-compressed (YCbCr) versions of any of these are also fine and are auto-converted to RGB (the common case for satellite "visual" COGs, including STAC-sourced ones — see [STAC support](#stac-support)). Floating-point DEMs / multi-band scientific data are not yet supported.

```json
{
  "id": "2034-development-plan",
  "type": "cog",
  "title": "Greater Mumbai Development Plan 2034",
  "description": "Sanctioned Development Plan 2034 raster.",
  "url": "https://pub-5d7a831c335c4d83b8b0f8ebe750e175.r2.dev/City-Tiles/Mumbai_Final_COG.tif",
  "attribution": "<a href='https://dpremarks.mcgm.gov.in/dp2034/'>MCGM</a>"
}
```

#### STAC support

`cog` layers are also produced automatically from [STAC](https://stacspec.org/) (SpatioTemporal Asset Catalog) sources — you don't need to know a COG's direct `.tif` URL up front if it's published as a STAC Item. Resolution lives in `js/stac-url-api.js`'s `StacAPI`, wired into `js/layer-source-resolver.js` the same way as the other dynamic sources above.

**Recognized inputs** (in `map-creator.html`'s "Add Layer" URL box, and as the `stac:` [dynamic layer shortcut](#dynamic-layer-shortcuts)):

| Input | Resolves via | Result |
|---|---|---|
| A bare `.tif`/`.tiff` URL | Used directly, no fetch | `cog` layer, `url` set to the file |
| A STAC Item JSON URL (`"type": "Feature"`, has `assets`) | Fetches the Item JSON | `cog` layer, `url` set to the best-matching asset's `href` |
| A `https://developmentseed.org/stac-map/?href=<item-json-url>&bbox=...&viz=asset:<key>` viewer share link | Fetches the `href` Item JSON, honoring `viz=asset:<key>` | `cog` layer, `url` set to the named asset's `href` |
| A STAC Collection or Catalog JSON URL (`"type": "Collection"` / `"Catalog"`) | Fetches the JSON, lists its `item`/`child` links | `map-creator.html` shows a picker to drill into a child collection or pick an item to import (see `handleStacImport` in `js/map-creator.js`) |

**Asset selection** (`StacAPI.pickCogAsset`): an explicit asset key (from `viz=asset:<key>`) wins if present; otherwise the first asset is picked in this preference order — `roles` includes `visual` **and** a GeoTIFF media type, then any GeoTIFF-typed asset, then any `visual`-role asset, then simply the first asset with an `href`.

**Title** (`StacAPI.buildTitle`): every resulting `cog` layer's `title` is prefixed with its capture date as `[YYYY-MM-DD]` (from `properties.datetime`), e.g. `[2026-08-27] Vantor WV03 Image B040001100882F10` — so layer lists (single import or the bulk atlas below) sort/scan chronologically at a glance.

**Footprint outline:** when the STAC Item has a `geometry`, it's carried into the resulting `cog` config's `geojson` field and drawn as a fill+line outline (the same `config.geojson` overlay mechanism `tms` layers use for mapwarper mosaics — see `_addSimpleStyleGeoJSONOverlay` in `js/mapbox-api.js`). This matters because a scene's `bbox` is an axis-aligned rectangle that can cover a lot of empty area for a narrow or diagonal footprint — the outline traces the actual scene geometry. The footprint feature's `properties.id` is set to the layer's title, so hovering it in the inspect badge (`js/map-marker-manager.js`, which falls back to a feature's `id` property when the layer has no `inspect` config of its own) shows the title rather than an opaque generated feature id.

**Attribution** (`StacAPI.buildAttribution`): the layer's `attribution` links through developmentseed.org's stac-map viewer — `https://developmentseed.org/stac-map/?href=<item-json-url>&viz=asset:<picked-key>` — rather than straight at the raw Item JSON, so clicking it opens something explorable (footprint, asset list, a preview of the picked asset) instead of a JSON blob.

**Examples:**
```
Direct COG:
?layers=stac:https%3A%2F%2Fvantor-opendata.s3.amazonaws.com%2Fevents%2FNepal-Flooding-Aug-2026%2FB040001100882F10.tif

STAC Item:
?layers=stac:https%3A%2F%2Fvantor-opendata.s3.amazonaws.com%2Fevents%2FNepal-Flooding-Aug-2026%2FB040001100882F10.json

stac-map viewer share link (percent-encoded, see note above):
?layers=stac:https%3A%2F%2Fdevelopmentseed.org%2Fstac-map%2F%3Fhref%3Dhttps%253A%252F%252Fvantor-opendata.s3.amazonaws.com%252Fevents%252FNepal-Flooding-Aug-2026%252FB040001100882F10.json%26viz%3Dasset%253Avisual
```

Pasting a STAC Collection (`collection.json`) or Catalog (`catalog.json`) URL only works through `map-creator.html`'s picker UI, not the `stac:` shorthand — a catalog has no single resulting layer to encode compactly, so there's nothing for the URL API to point at until a specific item is chosen.

**Bulk import (catalog or a single collection → atlas):** every level of the picker also offers a **"Load atlas from…"** button — "…all N collections" when browsing a Catalog, or "…this collection (N images)" once you've drilled into one. Either walks the relevant Collection(s), fetches every Item, and turns each into a `cog` layer (`StacAPI.buildAtlasFromCatalog` in `js/stac-url-api.js`), scoped to whichever level's URL the button was clicked from — the whole catalog, or just that one collection.

- Every layer is tagged (`tags: [collectionTitle]`) with its owning collection's title, so the layer list can be searched/filtered by event once loaded.
- Every layer's `description` includes `Captured <datetime>` from the item's `properties.datetime`, same as a single-item import (see `buildDescription` above).
- A Collection URL (or a Catalog whose items are linked directly with no sub-collections) is treated as the one collection to import — every layer gets that collection's tag.
- Items that fail to fetch or have no usable COG asset are skipped (logged to the console) rather than aborting the whole import.
- Layer ids are deterministic (derived from the STAC item's own `id`, deduplicated within the run) rather than the random suffix a single interactive import gets — reflects the fact that this list is regenerated in bulk rather than added to a live map one at a time.
- Unlike a single interactive import (added unchecked, so the user opts in), every layer in a bulk-built atlas is `initiallyChecked: true` — there's nothing else on this atlas, so leaving everything off would load a map that visibly shows nothing until each layer is checked by hand.

Once built, `StacAPI.publishAtlas(atlasData, sourceUrl)` immediately publishes the atlas to a textb.org pad (see `js/textb-sync.js`) and the result panel offers:

- **🚀 Load in map** (the primary action) — tells the parent window to navigate to `?atlas=<the pad's `/r/` raw-text URL>`, the way `js/geolibre-api.js` publishes whole-map projects to GeoLibre's `?url=` loader. No hosting step of your own — the map just opens with the new atlas. The pad id is a SHA-256 hash of `sourceUrl` (the catalog/collection URL being imported), not fixed — so importing the *same* STAC URL always resolves to the *same* pad, and anyone else who imports that URL converges on it too without coordinating an id. It's still just a "publish, then immediately load" transport, not a durable link: the next bulk import of that same URL overwrites it.
- **🔗 Open the generated pad** — a link to the pad's live collaborative editor page (`TextbSync.editUrl`, plain `/<id>/` rather than `/r/<id>/`), so the atlas JSON can be inspected or hand-edited directly — e.g. to prune layers or fix a title — before/after loading it.
- **⬇ Download JSON** — saves the atlas as a `.atlas.json` file instead, for anyone who wants a durable, self-hosted link (jsonkeeper.com, a gist, ...) rather than the pad.

### `geojson` — GeoJSON / KML

Inline or remote GeoJSON. Also accepts a KML URL (auto-converted using `js/kml-converter.js`).

In the Map Creator, PARIVESH `https://parivesh.nic.in/dms/okm/downloadDocument?...` KML download links are also accepted (fetched through the CORS proxy). Paste several separated by `;` to merge them into one layer; each feature then gets a `source_file` property (1-based).

| Field | Notes |
|---|---|
| `url` | Remote GeoJSON or KML URL. |
| `data` | Inline GeoJSON object (mutually exclusive with `url`). A layer drawn or imported in the layer editor carries its features here while it is shareable (see **Shareable layers** below). |
| `geojson` | Alternative inline GeoJSON property (`null` is treated as an empty FeatureCollection). |
| `dataSource` | `"localStorage"` to read from the in-browser cache populated by the layer creator UI (`url` is used as fallback). |
| `shareable` | `false` when the layer editor's **Shareable** box was unticked: the features stay in this browser (`dataSource: "localStorage"`) and the link carries only the layer's settings. Absent means shareable. |
| `clustered` | Enable point clustering. |
| `clusterMaxZoom`, `clusterRadius` | Standard Mapbox clustering options. |
| `clusterSeparateBy` | Property name used to split clusters into one source per value. |
| `clusterStyles` | Map of `{ propertyValue: { color } }` for per-value cluster styling. |
| `refresh` | Polling interval in milliseconds for refetching the remote URL. |
| `blink` | Animate the layer to blink while visible. |
| `inspect` | Popup configuration. |

```json
{
  "id": "aerodromes",
  "type": "geojson",
  "title": "Aerodrome 10km Buffer",
  "url": "https://gist.githubusercontent.com/planemad/.../india-aerodrome-10km-buffer.geojson",
  "inspect": { "id": "osm_id", "title": "Aerodrome", "label": "name" },
  "style": {
    "fill-color": "rgba(0,150,255,0.2)",
    "line-color": "#0096ff"
  }
}
```

### `js` — Custom JS data-mapping function

Fetches from an arbitrary API `url` and hands the raw response to an atlas-defined JavaScript function that gathers/paginates/transforms it into GeoJSON. Use this for API shapes that aren't plain GeoJSON, CSV, or a paginated feed `geojson`/`overpass` can't already handle. Once transformed, the layer renders through the same pipeline as a `geojson` layer — `style`, `inspect`, `clustered`, and `opacity` all work identically.

The data function lives in the atlas's own `config/{atlas}.js` file (e.g. `config/goa.js`), exported as `dataFunctions`, keyed by the layer's `id` (or `dataFunction` if that's set) — the same file/convention used by `inspect.onClick` handlers, just a different export. This keeps arbitrary fetch/parse code out of `mapbox-api.js` and scoped to the atlas that needs it.

| Field | Notes |
|---|---|
| `url` | API endpoint passed to the data function. **Required.** |
| `id` | Also used as the default lookup key into `dataFunctions` unless `dataFunction` is set. **Required.** |
| `dataFunction` | Name of the exported `dataFunctions` key to use, if different from `id`. |
| `refresh` | Polling interval in milliseconds — re-runs the data function and updates the source. Same semantics as `geojson`'s `refresh`. Not used with `viewport`. |
| `viewport` | `true` to fetch per map view instead of once. Usually left out: a data function written for the view sets it itself (see **Viewport layers** below). The data function is called with the current `bbox` on map `moveend`, using the same loader as the `overpass` type: debounced, cached by bbox containment, results merged and deduped by `feature.id`. The view is also rechecked when the map goes idle, so a view that settles outside the fetched area (e.g. after a globe-to-mercator transition) is fetched without another `moveend`. |
| `minzoom`, `bboxBuffer`, `debounce`, `maxFeatures` | With `viewport`, same semantics as the `overpass` type. Set `minzoom` for APIs that only accept small areas. |
| `viewportZoomLevels` | Optional ascending zoom thresholds (or set in the data function's `viewport`, see below), e.g. `[0, 5, 8, 11]`. Each band has separate feature and bbox caches, so an overview does not prevent fetching detail on zoom-in. Only the current band's cached features are displayed. |
| `viewportSampling` | Optional point-only display sampling: `{ "spacing": 60, "maxFeatures": 500, "maxzoom": 11 }`. Below `maxzoom`, fills screen-space grid cells with real points, with a hard displayed-point cap. Prefers existing representatives; on zoom-in, retains visible dots and adds candidates around them, even when retained dots share a cell. Carries displayed points into higher zoom-band caches without marking those areas fully fetched, and keeps the previous display while a new band loads. Re-samples cached candidates on map movement without another API request. Does not fill cells without data or load summaries. Set `"priority": "<property>"` to keep the feature with the lowest numeric value of that property in each cell (distance to the cell centre breaks ties) and to fill the cap in that order, e.g. `"priority": "rank"` for search relevance. |
| `style`, `inspect`, `clustered`, `clusterMaxZoom`, `clusterRadius`, `opacity` | Same semantics as the `geojson` type. |

```json
{
  "id": "aqi",
  "type": "js",
  "title": "Air Quality",
  "url": "https://backend.aqionline.in/api/devices?page=1&limit=50",
  "refresh": 300000,
  "attribution": "<a href='https://aqionline.in'>AQI Online</a>",
  "style": {
    "circle-radius": 5,
    "circle-color": "#4c7fff"
  },
  "inspect": { "id": "device_id", "title": "AQI Monitoring Station", "label": "device_id", "fields": ["aqi", "pm25", "pm10"] }
}
```

The matching function in `config/goa.js`:

```javascript
export const dataFunctions = {
  aqi: async ({ url }) => {
    // Paginate through `url`, gather results, and return a
    // GeoJSON FeatureCollection built from the response.
    // See config/goa.js for the full implementation.
  }
};
```

**Function signature:** `async ({ url, config, layerId }) => geoJsonOrGeometryLikeObject`. The return value is passed through the same normalizer used by `geojson`/`data` (`FeatureCollection`, a single `Feature`, or a bare geometry are all accepted).

**Viewport layers:** in viewport mode the function also receives `bbox` (`[west, south, east, north]`), `zoom`, and an `AbortSignal` as `signal`, which is aborted when a superseding fetch starts or the layer is stopped. Give every feature a stable `id` so results from overlapping views merge instead of duplicating. Throw to skip caching a failed area; set `error.isRateLimit = true` and `error.retryAfterMs` to back off.

A data function written for the view makes its layer a viewport layer by setting `viewport` on itself to the loader's options (`viewportZoomLevels`, `viewportSampling`, `bboxBuffer`, `minzoom`, ...), so the atlas JSON needs neither the flag nor the options. They apply under the layer's config, so any of them set in the JSON wins.

```js
export async function wikipedia({ url, bbox, signal, zoom, config }) { /* ... */ }

wikipedia.viewport = {
    viewportZoomLevels: [0, 5, 8, 11, 13, 15],
    viewportSampling: { spacing: 60, maxFeatures: 500, maxzoom: 11, priority: 'rank' },
    bboxBuffer: 1.2
};
```

See `wikipedia` in `config/world-wikipedia.js` (exported as a data function by `config/world.js`): its search bands (`SEARCH_BANDS`) choose, by zoom, how many regions the view is split into, how many articles each search returns and which infoboxes they must use, and its `viewportZoomLevels` come from the bands' `minzoom` so each band is cached separately. Its atlas entry needs only:

```json
{
  "id": "wikipedia",
  "type": "js",
  "url": "https://en.wikipedia.org/w/api.php",
  "inspect": { "label": "title", "onClick": "wikipediaSummary" }
}
```

**Notes:**
- Resolution happens via `js/inspection-handler-loader.js`'s `loadDataFunctions()`, which dynamically imports `config/{atlas}.js` — the same loader and file used for `inspect.onClick` handlers (`handlers` export vs. `dataFunctions` export).
- The atlas is resolved from the layer's `_sourceAtlas` (set by the layer registry when the config is loaded), so a `js` layer only works within an atlas that has a matching `config/{atlas}.js` module — there is no cross-atlas fallback.
- Errors thrown by the data function are caught and logged to the console; the layer simply fails to load rather than crashing the map.

### `csv` — CSV tabular data

CSV with one row per point. Latitude / longitude columns are **auto-detected** by name pattern (`lat`, `latitude`, `y`, `northing`, ... for latitude; `lng`, `lon`, `longitude`, `x`, `easting`, ... for longitude — see `GeoUtils.rowsToGeoJSON` in `js/map-utils.js` for the full pattern list). A column matches when its whole name is one of these, or one of them is a whole word of it (`Latitude (WGS84)`, `gps_lat`) — never a fragment of a longer word, so `Extent` or `Population` aren't taken for `x` / `lat`. Values must be numbers (an optional `°` or hemisphere letter is allowed); text that merely contains a number is not a coordinate. A header row repeated per section (as in sheets pasted from PDFs, often re-typed with stray spaces or unlabeled columns) continues the previous table's columns instead of starting a new table. Rows can instead be located by a `map` column holding a Google Maps / OpenStreetMap / Mapbox-style map link — see **Locating rows from a map link** below. Renders as points using the GeoJSON style pipeline.

| Field | Notes |
|---|---|
| `url` | CSV URL (e.g. a published Google Sheet `output=csv` link). |
| `data` | Inline CSV text or pre-parsed rows. |
| `cache` | Path to a static CSV under `/data/` used as a fast fallback before the remote URL responds. |
| `csvParser` | Custom parser function (rare; usually omit and let the default delimiter detection handle it). |
| `refresh` | Polling interval in milliseconds. |
| `style` | Mapbox circle/symbol properties (same as GeoJSON). |
| `inspect` | Popup configuration. |
| `saveUrl` | Deployed Google Apps Script web app URL (`…/exec`). Enables the inline **Comment** box in the marker popup, which appends a row (`latitude`, `longitude`, `notes`/`Notes`, `timestamp`/`Timestamp`, plus `atlas`/`layers` for map context) to the underlying Google Sheet for a new note, or updates that row's `notes` column in place when editing an existing one. See **Writing notes back to a Google Sheet** below. |

```json
{
  "id": "goa-schools",
  "type": "csv",
  "title": "Schools (by capacity)",
  "url": "https://docs.google.com/.../pub?output=csv",
  "cache": "data/dfes/goa-schools.csv",
  "style": {
    "circle-radius": ["case", [">", ["get", "Capacity"], 500], 8, 5],
    "circle-color": "#e11d48"
  }
}
```

#### Locating rows from a map link

Instead of (or alongside) latitude / longitude columns, a row can carry a link to the place in a common web map, in a column named `map` (also `maps`, `map_url`, `map_link`, `map url`, `map link`; case-insensitive). The coordinates are parsed from the link itself — no network request — so a sheet can be filled by pasting the browser's address bar from Google Maps or OpenStreetMap. A row's lat/lng columns win when they hold valid coordinates; the map link is used for rows where they are missing or empty. Rows whose link can't be parsed are skipped like rows without coordinates. This applies to `csv` and `sheet` layers alike.

| Link | Example | Point used |
|---|---|---|
| Google Maps view | `https://www.google.com/maps/@15.6127617,73.805971,740m/data=!3m1!1e3` | `@lat,lng` (map centre) |
| Google Maps place | `https://www.google.com/maps/place/…/data=…!3d15.6131!4d73.8042` | `!3d<lat>!4d<lng>` (the place's pin, preferred over the `@` centre) |
| OpenStreetMap | `https://www.openstreetmap.org/#map=18/15.612841/73.802628` | `#map=zoom/lat/lng` |
| OpenStreetMap marker | `https://www.openstreetmap.org/?mlat=15.61&mlon=73.80#map=17/15.61/73.80` | `mlat` / `mlon` (preferred over the view centre) |
| Mapbox / MapLibre hash (openstreetmap.in, amche.in, ...) | `https://www.openstreetmap.in/#17/15.612573/73.802941` | `#zoom/lat/lng` |
| Other `ll=` / `?lat=&lon=` links | `https://maps.example.com/?ll=15.61,73.80` | `ll` / `lat`, `lon` |

Shortened links (`maps.app.goo.gl/…`) carry no coordinates — open them in a browser and paste the full URL instead. Parsing is shared with the search box's coordinate input (`parseMapURL` in `js/search/coordinate-parser.js`).

```csv
name,map
Site A,https://www.openstreetmap.org/#map=18/15.612841/73.802628
Site B,https://www.google.com/maps/@15.6127617,73.805971,740m/data=!3m1!1e3
Site C,https://www.openstreetmap.in/#17/15.612573/73.802941
```

#### Writing notes back to a Google Sheet

A `csv` layer backed by a Google Sheet can opt into the inline **Comment** box that leads every marker popup while the layer is active: click any point, write a note, and **Save** appends a row to the sheet with `latitude`, `longitude`, `notes`, and `timestamp` columns, plus `atlas` and `layers` capturing the map context (the live `?atlas` and `?layers` URL parameters) when the note was added. Clicking an *existing* note prefills the same box for editing — saving it there updates that row's `notes` column in place instead of appending a duplicate, since a note's `latitude` + `longitude` + `timestamp` are unique together and identify the row to update.

Writes go through a small **Google Apps Script web app** that you deploy on your own sheet — there is no shared backend and **no end-user sign-in**. The deployed script runs as *you* (the sheet owner) and appends/updates the row, so any visitor can add or edit a note without authenticating and without an "unverified app" warning. Each sheet has its own script URL, configured per-layer as `saveUrl`.

The browser only needs the `saveUrl`; column mapping and the append/update happen inside the script. The script targets the tab matching the layer URL's `gid` (falling back to the active sheet) and maps values onto columns by header name, case-insensitively: `latitude`/`lat`, `longitude`/`lng`/`lon`, `notes`/`note`/`comment`, `timestamp`/`time`/`date`, `atlas`, `layers`. If the sheet is missing a column for any of these fields, the script adds a labelled header column for it on the first write, so nothing is silently dropped. A request editing an existing note sends `action: "update"` with a `match` object (`{ latitude, longitude, timestamp }`) instead of fresh `latitude`/`longitude`/`timestamp` values; the script scans existing rows for that exact match and overwrites just the `notes` cell, returning an error if no row matches.

**Step 1 — Add the script to your sheet.** Open your Google Sheet → **Extensions → Apps Script**, delete the placeholder, and paste:

```javascript
function doPost(e) {
  try {
    var data = JSON.parse(e.postData.contents);
    var ss = SpreadsheetApp.getActiveSpreadsheet();

    // Target the tab matching the layer's gid; fall back to the active sheet.
    var sheet = null;
    if (data.gid !== undefined && data.gid !== '') {
      var sheets = ss.getSheets();
      for (var i = 0; i < sheets.length; i++) {
        if (String(sheets[i].getSheetId()) === String(data.gid)) { sheet = sheets[i]; break; }
      }
    }
    if (!sheet) sheet = ss.getActiveSheet();

    var aliases = {
      latitude:  ['latitude', 'lat'],
      longitude: ['longitude', 'lng', 'lon', 'long'],
      notes:     ['notes', 'note', 'comment', 'comments', 'description'],
      timestamp: ['timestamp', 'time', 'date', 'datetime', 'created'],
      atlas:     ['atlas'],
      layers:    ['layers', 'layer']
    };

    var lastCol = sheet.getLastColumn();
    var headers = lastCol > 0 ? sheet.getRange(1, 1, 1, lastCol).getValues()[0] : [];
    var placed = {};
    var colOf = {};
    headers.forEach(function (h, i) {
      var key = String(h).trim().toLowerCase();
      for (var field in aliases) {
        if (!placed[field] && aliases[field].indexOf(key) !== -1) {
          colOf[field] = i;
          placed[field] = true;
          break;
        }
      }
    });

    // Add a labelled header column for any required field the sheet is missing.
    var added = false;
    for (var field in aliases) {
      if (!placed[field]) {
        headers.push(field);
        colOf[field] = headers.length - 1;
        placed[field] = true;
        added = true;
      }
    }
    if (added) sheet.getRange(1, 1, 1, headers.length).setValues([headers]);

    // Editing an existing note: latitude+longitude+timestamp are unique per
    // note, so `match` identifies the row to update in place instead of
    // appending a duplicate.
    if (data.action === 'update' && data.match) {
      var lastRow = sheet.getLastRow();
      var matchRow = -1;
      if (lastRow > 1) {
        var body = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
        for (var r = 0; r < body.length; r++) {
          if (String(body[r][colOf.latitude]) === String(data.match.latitude) &&
              String(body[r][colOf.longitude]) === String(data.match.longitude) &&
              String(body[r][colOf.timestamp]) === String(data.match.timestamp)) {
            matchRow = r + 2; // +1 for the header row, +1 for 1-based row numbers
            break;
          }
        }
      }

      if (matchRow === -1) {
        return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: 'Matching note not found' }))
          .setMimeType(ContentService.MimeType.JSON);
      }

      sheet.getRange(matchRow, colOf.notes + 1).setValue(data.notes != null ? data.notes : '');
      return ContentService.createTextOutput(JSON.stringify({ status: 'ok' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var row = new Array(headers.length).fill('');
    for (var field in aliases) {
      row[colOf[field]] = data[field] != null ? data[field] : '';
    }

    sheet.appendRow(row);
    return ContentService.createTextOutput(JSON.stringify({ status: 'ok' }))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ status: 'error', message: String(err) }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ status: 'ok' }))
    .setMimeType(ContentService.MimeType.JSON);
}
```

**Step 2 — Deploy it.** In the Apps Script editor: **Deploy → New deployment → ⚙ → Web app**.
- **Execute as:** *Me*
- **Who has access:** *Anyone* — **not** "Anyone with Google account" (that forces sign-in and returns `401`/CORS errors to the browser).
- **Deploy**, approve the one-time authorization prompt (this is you authorizing your *own* script — visitors never see it), and copy the **Web app URL** (ends in `/exec`).

Then verify it's public: open the `/exec` URL in an **incognito** tab. It should return `{"status":"ok"}` (from `doGet`). If you get a Google sign-in page instead, the access setting is wrong.

> Editing the script later requires **Deploy → Manage deployments → Edit → New version** for changes to take effect. The `/exec` URL stays the same.
>
> If the `/exec` URL still forces login after setting "Anyone", the owner is likely a **Google Workspace** account whose admin blocks public web apps — use a personal `@gmail.com` account or have the admin allow anonymous web-app publishing.

**Step 3 — Add `saveUrl` to your layer.** Keep `url` as the read-only CSV export and add `saveUrl`:

```json
{
  "id": "community-notes",
  "type": "csv",
  "title": "Community Notes",
  "url": "https://docs.google.com/spreadsheets/d/<id>/export?format=csv&gid=<gid>",
  "saveUrl": "https://script.google.com/macros/s/AKfyc.../exec",
  "inspect": { "fields": ["notes", "timestamp"], "fieldTitles": ["Notes", "Time"] }
}
```

Ideally your sheet has a header row with `latitude`, `longitude`, `notes`, `timestamp`, `atlas`, and `layers` columns, but you don't have to create them — the script adds any missing column (labelled with the field name) on the first write. After a successful save the layer refreshes (~2s) so the new point appears — note Google's CSV export can lag a few seconds behind the edit.

The client side is implemented in `js/google-sheets-writer.js`'s `saveRow()`; the popup UI lives in `js/map-marker-manager.js`. Without `saveUrl`, a sheet layer stays read-only and the comment box's **Save** action reports that the layer is read-only.

> Already have a `doPost` deployed from before this update-in-place matching was added? It only ever appends, so editing an existing note there creates a duplicate row rather than updating it. Paste the script above into **Extensions → Apps Script**, then **Deploy → Manage deployments → Edit → New version** to pick up the fix — the `/exec` URL stays the same.

### `routes` — Route network in a Google Sheet

A network of routes and their stops kept in a Google Sheet, drawn in the route style (`ROUTE_STYLE` in `js/search/route-geojson.js`) and edited like any other route. The sheet has a `locations` tab and a `routes` tab; their columns, link formulas and the Apps Script are in [docs/route-sheets.md](route-sheets.md).

| Field | Required | Notes |
|---|---|---|
| `url` | yes | The sheet's edit URL. Without `saveUrl` it is read through Google's CSV export, so the sheet must be shared "Anyone with the link can view". |
| `saveUrl` | no | The `/exec` URL of the sheet owner's Apps Script web app. With it the layer is read through the script and can be saved; without it the layer is read only. |
| `readOnly` | no | `true` keeps the layer read only even with a `saveUrl`: route edits stay in the link. In a sheet atlas this is the `read-only` column of the map's row in the `layers` tab. The layer editor's **Save settings** also has a Read only switch, kept per sheet in the browser. |
| `locationsGid`, `routesGid` | no | The tabs' `gid`s. Without them the tabs are found by name (`locations` and `routes`). |
| `style`, `inspect` | no | Merged over the route style and inspect settings. |

```json
{
  "id": "goa-cycle-network",
  "title": "Goa cycle network",
  "type": "routes",
  "url": "https://docs.google.com/spreadsheets/d/<SHEET_ID>/edit",
  "saveUrl": "https://script.google.com/macros/s/<DEPLOYMENT_ID>/exec",
  "initiallyChecked": true
}
```

**How it loads.** `js/route-sheet-layer.js` reads both tabs, routes each `routes` row through its stops with the named service (Mapbox by default, so a Mapbox token is needed, as for any route), and hands the routes to the route store. They show as route cards in Find's Routes section and in the layer's legend. A row with fewer than two known stops is skipped and named in the legend.

**Editing and saving.** The route cards edit a sheet's routes as they edit any other: reverse, remove a stop, change the routing profile or colour, duplicate, delete, drag the line or drop a pin on it to add a stop. None of this is written to the URL, and nothing reaches the sheet until **Save** in the sync bar at the top of the legend. The bar shows what Save would write: routes changed or added, new stops, routes deleted. Save compares the routes as they are now with the sheet as it was loaded and writes only the rows that differ. A stop within 60 m of an existing waypoint reuses that waypoint's id; any other stop becomes a new waypoint row. **Refresh** reads the sheet again and discards unsaved edits.

**Conflicts.** Save always re-reads the sheet first. If someone changed, deleted or added one of the rows it would write since it was loaded, nothing is written and the bar goes into conflict mode. It lists each conflicted row with **Insert as new** (your version is written as a new row with a fresh id, and the sheet's row stays) and **Discard mine** (the sheet's version stands). While any conflict is open, Save is off and conflicted rows can't be written or deleted. The layer reloads from the sheet once the last conflict is settled.

**Exporting to a sheet.** Download on a route card, or Export on a route layer in the layer editor, offers a **Route sheet** CSV option. It writes a waypoints CSV and a routes CSV in this layout, with each route's amche link in a `link` column, ready to paste into the sheet.

**Implementation:** `_createRoutesLayer` in `js/mapbox-api.js` draws the layer as `geojson` once `routeSheets.load()` returns; the other dispatch switches treat it as `geojson`. It takes the default (middle) slot in `getInsertPosition`.

### `sheet` — Google Sheet, every tab combined

Like `csv`, but instead of one tab's export URL, `url` is just the spreadsheet itself — every tab is discovered and fetched, and their rows are merged client-side into a single layer. Useful when related data is split across tabs (e.g. one per taluka/region) that should render as one map layer.

Google's CSV export (`/export?format=csv&gid=<gid>`) only ever returns a single tab — there is no spreadsheet URL that returns every tab combined. A `sheet` layer instead: lists every tab by scraping the spreadsheet's public `/htmlview` page (name + `gid` per tab, no publish-to-web or API key needed — just "Anyone with the link can view"), fetches each tab's CSV separately, and concatenates the rows. Each row gets a `$sheet` field naming its source tab — the same auto-generated, `$`-prefixed convention as `$row`/`$table` (see `DataUtils.parseCSV` in `js/map-utils.js`), not a real column from the sheet — and its `$row` id is prefixed with the tab's `gid`, so ids stay unique across tabs. The merge happens **on every layer load** (and again on each `refresh` tick) — it is not a one-time snapshot, so edits to any tab show up on next load like a normal `csv` layer.

This is the live equivalent of `map-creator.html`'s "All Sheets (combined)" option, which does the same fetch-and-merge but bakes the result into a static `localStorage` snapshot at layer-creation time instead of re-fetching on every load — see `js/map-creator.js`. Both share the fetch/merge implementation in `js/google-sheets-api.js`.

| Field | Notes |
|---|---|
| `url` | Any URL containing `docs.google.com/spreadsheets/d/<id>/...` — the spreadsheet's `/edit` link works as-is. A `gid` in the URL, if present, is **ignored** since every tab is merged. **Required.** |
| `refresh` | Polling interval in milliseconds. Each tick re-fetches and re-merges **every** tab, so keep this well above the single-tab default if the sheet has many tabs. |
| `style` | Mapbox circle/symbol properties (same as `csv`/GeoJSON). |
| `inspect` | Popup configuration. |

```json
{
  "id": "field-survey",
  "type": "sheet",
  "title": "Field Survey (All Tabs)",
  "url": "https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz/edit",
  "style": {
    "circle-radius": 5,
    "circle-color": "#3b82f6"
  },
  "inspect": {
    "fields": ["$sheet", "Status"]
  }
}
```

**Notes:**
- **No `saveUrl`.** Write-back needs one target tab (see `csv`'s **Writing notes back to a Google Sheet** above); a merged `sheet` layer has no single tab to append to, so the Add Note button stays unavailable regardless of `saveUrl`.
- **Cost scales with tab count.** Loading (or refreshing) fetches every tab, one request each — fine for a handful of tabs, less so for dozens. If you only need one tab, use `csv` with an explicit `&gid=<gid>` instead; it's a single request.
- Renders through the same pipeline as `csv` (same `csv-${id}` source, same style/inspect semantics) — everything documented above under `csv` besides `saveUrl` and its single-tab `url` applies here too.
- A tab that fails to fetch is skipped (logged to the console) rather than failing the whole layer.

### `arcgis` — ArcGIS REST FeatureServer / MapServer layer

A single vector layer of an [ArcGIS REST](https://developers.arcgis.com/rest/services-reference/enterprise/layer-feature-service/) `FeatureServer` or `MapServer`, loaded by paging through the layer's `query` endpoint (`f=geojson`, `outSR=4326`) when the layer is turned on. The combined result is rendered through the standard GeoJSON pipeline, so `style`, `inspect`, `clustered`, and `opacity` work identically to a `geojson` layer.

A separate type exists because Mapbox GL's `geojson` source takes one URL and cannot page: ArcGIS servers cap each response at the layer's `maxRecordCount` (commonly 1000–2000) and silently drop the rest. For layers that fit in one response, a plain `geojson` layer pointing at the `query` URL is simpler and works just as well — the creator picks between the two automatically (see below).

| Field | Notes |
|---|---|
| `url` | Layer URL, e.g. `https://host/server/rest/services/Folder/Service/FeatureServer/1`. A trailing `/query?...` is ignored. **Required.** |
| `where` | SQL `where` clause. Default `1=1`. |
| `outFields` | Comma-separated fields to request. Default `*`. |
| `pageSize` | Features requested per page. Set it to the layer's `maxRecordCount`. Default `1000`. |
| `orderBy` | Field for `orderByFields`, which makes paging deterministic. The creator sets it to the layer's object-id field when the server supports advanced queries. |
| `maxFeatures` | Hard cap on features loaded. Default `50000`. |
| `style`, `inspect`, `clustered`, `attribution` | Same semantics as the `geojson` type. |

Pages are fetched up to 4 at a time once the total is known (`returnCountOnly`), and the result is cached in memory per query so restyling a layer does not re-download it. The server must allow CORS and `f=geojson` queries (ArcGIS Server 10.4+ / ArcGIS Online); token-protected services are not supported.

```json
{
  "id": "delhi-zones",
  "type": "arcgis",
  "title": "Delhi Master Plan zones",
  "url": "https://gis.dda.org.in/server/rest/services/Hosted/MASTER_PLAN_OF_DELHI_2047/FeatureServer/1",
  "pageSize": 2000,
  "orderBy": "objectid",
  "inspect": { "id": "objectid", "label": "zone", "fields": ["zone", "area"] }
}
```

#### Inheriting an ArcGIS layer's own styling

ArcGIS layers carry their authored symbology in `drawingInfo` (`.../FeatureServer/N?f=json`). When the creator adds one it converts that into the layer's `style`, so the layer opens looking like the service's own map. The **Use the service's own styling** checkbox (shown when the service has a renderer) turns this off; the style then starts from the simple controls.

| ArcGIS renderer | Becomes |
|---|---|
| `simple` | literal `fill-color` / `line-color` / `line-width` (or `line-*` for lines, `circle-*` for points) |
| `uniqueValue` | a `match` per property on the renderer's field, the default symbol as the fallback (a missing default draws nothing, as in ArcGIS). Several fields match on their joined text |
| `classBreaks` | a stepped expression per property on the renderer's field |

The result is ordinary style JSON, so it opens in the Style editor's Categorized / Graduated modes. Also carried over: dash patterns (`line-dasharray`), the layer's `transparency` (as `fill-opacity` / `line-opacity`, since ArcGIS colours already hold their own alpha), a simple label field (`text-field`, `text-color`, `text-size`) and the service's `minScale` / `maxScale` as `minzoom` / `maxzoom`. Symbol sizes convert from points to pixels.

Line-hatch fills (horizontal, vertical, forward / backward diagonal, cross, diagonal cross) are drawn as real hatches - see [Hatch fills](#hatch-fills-fill-pattern). Not everything survives: picture fills are drawn as a flat colour, picture and non-circle markers as circles, a dash pattern that differs per class uses one pattern, and heatmap and other renderer types are skipped. The creator lists what was approximated under the checkbox. Server-rendered raster output and static snapshots don't use this.

#### Hatch fills (`fill-pattern`)

A fill can be drawn as hatched lines by giving `fill-pattern` a hatch name: `"hatch|<kind>|<colour>|<spacing>|<width>"`, e.g. `"hatch|diagonal-cross|#000000|8|1"`.

| Part | Values |
|---|---|
| `kind` | `horizontal`, `vertical`, `forward-diagonal` (`/`), `backward-diagonal` (`\`), `cross`, `diagonal-cross` |
| `colour` | any hex or `rgb()` / `rgba()` colour (alpha is kept); the background stays transparent |
| `spacing`, `width` | line spacing and line width in px; default `8` and `1` |

There is no image to host: the map draws each hatch the first time a layer asks for it (the `styleimagemissing` event, supported by Mapbox GL JS and MapLibre), so `fill-pattern` also works as a data-driven expression, one image per distinct name. A pattern replaces `fill-color` for the polygons it covers, so to hatch only some classes put the pattern on its own style variant, scoped by a variant `filter`, over a plain fill that is transparent for those classes (this is what the ArcGIS import writes):

```json
"style": {
  "hatch/filter": ["in", ["to-string", ["get", "use_zones"]], ["literal", ["G1", "G2"]]],
  "hatch/fill-pattern": ["match", ["to-string", ["get", "use_zones"]], "G1", "hatch|forward-diagonal|#000000|8|1", "hatch|diagonal-cross|#000000|8|1"],
  "fill-color": ["match", ["to-string", ["get", "use_zones"]], "R", "#f59e0b", "rgba(0, 0, 0, 0)"]
}
```

In the style editor a `fill-pattern` row has the same `value`, `by data` and `{ }` modes as a colour. By data reads a `match` like the one above - the field, and one branch per value - and shows each branch's hatch as a small swatch beside its value; clicking a swatch opens the hatch editor (pattern, line colour, line opacity, spacing, line width). The single value and the fallback ("Other values") are edited the same way. Hover / selected overrides aren't offered for patterns, and a graduated pattern picks one hatch per class (hatches can't be blended).

Variants stack in reverse key order, so keys written first draw on top. Hover and selected highlights come from the plain fill underneath. Legends and thumbnails show the plain fill, so a hatched class appears as an outline only.

#### Drawing a layer and editing its features

**Add Map** (the console's map actions) opens the layer editor on a new layer with no data source, named "Untitled map". Its Data card still takes a link or a file to import; until one is loaded the layer is drawn on the map. **Clear** in the Data card (edit mode) does the same for any layer: the data source is dropped and the layer's description and style are kept.

- **Drawing.** With **Draw** on (it starts on for a layer with no data), map clicks add vertices instead of selecting features (`js/feature-draw.js`). Click the first vertex again to place a point. Otherwise keep clicking to draw a line: click the last vertex to end it, or the first vertex (of three or more) to close an area. **Esc** drops the sketch and **Backspace** its last vertex.
- **Properties.** A finished feature gets `fid` (one past the highest), `$rowid` (its row) and `name` ("Point 1", "Line 2", "Area 1"), and a key / value form opens on it. Changes apply as they are typed; **Delete** drops the feature. A default whose column was removed from every feature isn't added again.
- **Features table.** The Features section lists every feature of a layer whose data the editor holds (`js/creator-features.js`): drawn, uploaded, stored with the layer (`data` / `dataSource: "localStorage"`) or copied. In edit mode each cell is editable (numbers and booleans keep their type), each row has a delete button, each column header a button that removes it from every feature, and **+** adds a column. A row's icon zooms the map to it. Coordinates are kept to 6 decimals.
- **Read-only data.** A GeoJSON or CSV layer read from a link shows its loaded features read only, with **Make an editable copy**: for a new layer the loaded data replaces the link; for an existing layer the original is left as it was and a copy (`<id>-copy`, "(copy)" title, same settings and style, the loaded features as its own data) is added beside it and opened for editing. Tile layers (vector, raster, WMS, ...) have no Features section.

#### Shareable layers

**Shareable** sits beside the layer's title in the editor, with the layer's other options. A layer read from a link is always shareable: the map link carries the link and the layer's settings, so the box is ticked and fixed. A layer whose data the editor holds has it ticked by default and can untick it. Shareable, the features ride in the map link as the layer's `data` (coordinates to 6 decimals) and are also kept in this browser, so anyone with the link sees them. Unticked, the layer is saved with `dataSource: "localStorage"` and `shareable: false`, and only this browser has the features.

The box is disabled when the link with the features in it would pass 8,000 characters, what browsers and servers commonly accept (`URL_MAX_LENGTH` in `js/layer-customizations.js`); its tooltip gives the size. The layer then reads its features from this browser until they are few enough to fit. Customizations of any layer (style, filter, opacity, ...) always ride in the link; see the editor's Save settings for how much of it they use.

#### One editor for adding and editing layers

The editor reads top to bottom in the order a layer is built:

1. **Layer** - thumbnail, title, description and attribution; for a layer on the map its live tools (opacity, order, zoom, export, compare, isolate, mask) as one row of icons; then **Shareable** and **JSON**, which opens the layer's Configuration JSON and metadata.
2. **Data source** - the Data card. **Load** shows only for a link not loaded yet or an Overpass query; a loaded link has a small reload button. **Source settings** (layer type, bounding box) stays collapsed.
3. **Filter** - which features are shown; **Add filter** / **Edit** opens the style editor's Rules.
4. **Features** - the feature table and drawing, then **Feature popup** (feature id, name and the fields shown on click) and the raw **GeoJSON**, both collapsed.
5. **Style** - the legend; **Edit** opens the style editor.

Each step shows only once it applies: a new layer starts with just its data source (and drawing), Filter waits for a feature, rasters have no Filter or Features, and while viewing a layer only its data source, any filter and its style are listed. The title bar looks the same viewing and editing: one amber primary action (Edit Layer, Save Layer) and outlined secondary ones.

Adding a layer and editing one are the same screen, `map-creator.html`. **Add Map** (and a data link from search, or files dropped on the map) opens it straight into an edit of a blank "Untitled map" with drawing on: draw on the map, paste a link or upload files, then customize it. Until **Save Layer** the new layer is only a preview, and **×** discards it. Editing opens the editor on an existing layer, so everything the layer already carries is filled in: the data source (loaded again from its URL, query or stored data), title, description and attribution, the inspect fields (feature id, name and the fields shown), the style, filters and every other setting, in the Configuration JSON. The layer stack's edit action and the attribution bar's edit link all open it.

- **Live preview.** While editing, the layer on the map is replaced by a live preview of your changes, in the same place in the stack. **Save Layer** keeps it (the URL then carries the edited layer, not the original reference); the panel returns to view mode. **Undo** and **Redo** step through the changes made so far, and the **×** cancels the edit: the original comes back untouched.
- **View and edit modes.** An existing layer opens read-only; the title bar starts with `#<layer-id>` (a link to the current scene with this layer open) and an **Edit Layer** button. Only in edit mode do the thumbnail (style), the data card (data source) and the description open for editing.
- **The Data card.** The data source is one card. For a layer that already has data it is collapsed to the link and, beneath it, the layer type (GeoJSON, Vector tiles, ArcGIS layer, ...), with an icon for the kind of data: `bounding-box-circles` for vector tiles, `image` for rasters, `globe` for web services and APIs (WMS, WFS, ArcGIS, Overpass, Allmaps, MapWarper, ...), `filetype-csv`, `filetype-json`, `filetype-xml` for KML and `file-earmark-zip` for GeoPackage and Shapefile. Hovering the icon describes the kind; kinds are told apart by icon, not colour. **Edit** expands the card: the link becomes an input (the upload button shows only while it is empty), with a "supported formats" link that opens help cards, each with an icon, a description and an example link to try.
- **Replacing the source.** Paste a different link or upload a file in the Data card. Once it has loaded you choose what happens to the styling:
  - **Keep current styling** (default): the layer's style, filters, zoom range and other settings stay. Inspect settings narrow to the fields the new data actually has, and attribution follows the new source.
  - **Restyle layer**: the style a new layer would get from that data: from its geometry, the service's own styling when it has one (ArcGIS), and the atlas defaults in `config/_defaults.json`, which sit under every style.
  Switching between the two re-applies the new source each way.
- **Uploading files.** Several files picked at once become one layer. Files uploaded into a layer that already holds features of its own (drawn, uploaded, an editable copy) add their features to it; a layer read from a link has its source replaced.
- **Save to file.** Beside **Save to GitHub gist**, for a layer whose features the editor holds: saves them as GeoJSON on this computer. Where the browser has the File System Access API (Chrome, Edge), a single `.geojson` file opened with Upload Files is written back in place, any other layer is saved to a file chosen the first time and to that file after, and the file stays with the layer in this browser across reloads. Other browsers download a copy.
- **What can be edited.** Layers with a URL, an Overpass query, or stored or inline GeoJSON have a source to reload. A layer with no data source of its own (a base-map `style` layer, a `layer-group`, `wmts`, `img`) opens with its settings editable as JSON.

#### Adding ArcGIS REST and WFS layers in the layer creator

Paste any of these into the "Add a New Map Layer" URL box (`map-creator.html`):

- An ArcGIS directory, folder or service URL (`https://host/server/rest/services/`) opens a tree browser; expand folders and services and click a layer to load it.
- An ArcGIS layer URL, including a `.../FeatureServer/1/query?...` URL copied from a web map's network requests, loads that layer directly and opens the tree at its position so another layer can be picked. Only `where` is read from a pasted query; viewport parameters (`geometry`, `quantizationParameters`, `outFields`, ...) are ignored.
- A WFS endpoint (`...?service=WFS`) opens a tree of its feature types. A `GetFeature` URL with `typeName`/`typeNames` loads that type directly. The server needs a JSON output format (`application/json`, GeoJSON); WFS has no `arcgis`-style type because GetFeature already returns GeoJSON, so it becomes a plain `geojson` layer.

Under **Advanced: data output** the creator offers every output that fits the source and preselects one:

| Output | Resulting layer | Use when |
|---|---|---|
| GeoJSON URL | `geojson` with the `query` / `GetFeature` URL | The whole layer fits in one response (ArcGIS: feature count ≤ `maxRecordCount`). Preselected when it fits. Shareable and tiny. |
| ArcGIS paged | `arcgis` | The layer has more features than one response holds. Preselected in that case. |
| Static snapshot | local `geojson` | You want a frozen copy. Stored in the browser only, not shareable. |
| Server-rendered map tiles | `tms` using the `MapServer/export` endpoint with `{bbox-epsg-3857}` | A `MapServer` layer where the service's own symbology matters more than restyling or inspecting features. |

### `overpass` — OpenStreetMap Overpass API

Live OSM data fetched from an [Overpass API](https://wiki.openstreetmap.org/wiki/Overpass_API) endpoint using a user-supplied Overpass QL query. The response is converted to GeoJSON via [`osmtogeojson`](https://github.com/tyrasd/osmtogeojson) (loaded as ESM from jsdelivr) and rendered through the standard GeoJSON pipeline — so `style`, `inspect`, `clustered`, and `opacity` work identically to a `geojson` layer.

The layer refetches on map `moveend` (debounced 750ms). A bbox-containment cache skips the network call when the current viewport already lies inside a previously-fetched (buffered) bbox, and merges results across fetches deduped by OSM ID, so panning around the same area is free.

`feature.id` is set by `osmtogeojson` to the canonical `"node/123"` / `"way/456"` / `"relation/789"` form, which works directly with `?selected=<layerId>:<featureId>` deep links. `inspect.id` defaults to `"id"` if not set. Every feature also gets a synthetic `$url` property (same `$`-prefixed convention as `csv`/`sheet`'s `$row`/`$table`/`$sheet` — not real OSM data) linking to that feature's own page on openstreetmap.org.

Below `minzoom`, the layer stops auto-refreshing (to avoid expensive worldwide queries) and shows a dismissible message with a manual "Refresh" link instead of silently doing nothing — click it to fetch the current viewport once regardless of zoom.

`style`'s paint properties are filtered by the geometry types actually present in each fetch — same logic as the `osm()` dynamic layer shorthand (see `OSMApi.mergeStyleForGeometryTypes` in `js/osm-url-api.js`). A `fill-color` in `style` only takes effect once the result contains a Polygon/MultiPolygon feature, `circle-*` only once it contains a Point, and so on — so a style written without knowing the query's exact geometry mix (e.g. a `power=line` query that's almost entirely LineStrings) can't paint a fill/circle layer with nothing to draw. Because of this, paint layers are created lazily on the first batch of data rather than at layer-add time.

| Field | Notes |
|---|---|
| `query` | Overpass QL query. **Required.** Supports placeholders `{{bbox}}` (south,west,north,east — Overpass order), `{{center}}` (lat,lng), `{{zoom}}`. If the query does not begin with a setting block (`[...]`), `[out:json][timeout:N];` is auto-prepended. If you write your own settings block, **you must include `[out:json]`** — other output formats cannot be parsed. |
| `endpoint` | Primary Overpass API endpoint. Default: `https://overpass-api.de/api/interpreter`. Use a mirror (e.g. `https://overpass.kumi.systems/api/interpreter`) or self-hosted instance for higher rate limits. A built-in fallback mirror is appended automatically (see below). |
| `endpoints` | Explicit ordered endpoint list, tried in sequence on failure. Overrides `endpoint` and disables the built-in fallbacks. |
| `minzoom` | Below this zoom, the layer doesn't auto-fetch (see above — the user can still manually refresh). Use to avoid expensive worldwide queries. Recommended ≥ 12 for point queries, ≥ 10 for areas. |
| `bboxBuffer` | Multiplier applied to the viewport bbox before fetching, so small pans don't trigger refetches. Default `1.5` (50% extra on each axis). |
| `timeout` | Overpass `[timeout:N]` seconds, used only when the header is auto-prepended. Default `25`. |
| `maxFeatures` | Hard cap on features kept from a single response. Default `5000`. Excess features are dropped with a console warning. |
| `debounce` | Milliseconds to wait after `moveend` before issuing a fetch. Default `750`. |
| `style`, `inspect`, `clustered`, `attribution` | Same semantics as the `geojson` type, except `style` is geometry-filtered as described above. |

```json
{
  "id": "osm-cafes",
  "type": "overpass",
  "title": "Cafés (OSM)",
  "query": "nwr[\"amenity\"=\"cafe\"]({{bbox}}); out geom;",
  "minzoom": 13,
  "attribution": "© OpenStreetMap contributors (via Overpass API)",
  "style": {
    "circle-color": "#e11d48",
    "circle-radius": 5,
    "circle-stroke-color": "#fff",
    "circle-stroke-width": 1
  },
  "inspect": {
    "id": "id",
    "title": "Café",
    "label": "name",
    "fields": ["cuisine", "opening_hours", "website"]
  }
}
```

**Notes:**
- Overpass is shared infrastructure with strict rate limits. Pick a high `minzoom` and a narrow query (specific tags + bbox) before deploying.
- The default endpoint supports CORS; no proxy is needed.
- **Endpoint failover:** `overpass-api.de` frequently returns `504` under load, so a failed request (network error, `429`, `500`, `502`, `503`, `504`) is retried against the next endpoint in the list — by default `https://maps.mail.ru/osm/tools/overpass/api/interpreter`, a CORS-enabled public mirror. The endpoint that last succeeded becomes sticky, so a dead primary isn't retried on every pan. Only when *every* endpoint fails does the error surface (and a rate-limit/timeout status then triggers the usual backoff). Set `endpoints` to control the list, e.g. a single self-hosted URL to opt out of the public mirror.
- Mirrors can lag the main instance and can be slower, so features may differ slightly after a failover.
- HTTP errors and timeouts are logged to the console; the layer keeps any features already loaded.

### `img` — Single image overlay

A georeferenced raster bounded by a bounding box. Useful for thumbnails, daily satellite snapshots, etc.

| Field | Notes |
|---|---|
| `url` | Image URL (PNG/JPEG). **Required.** |
| `bounds` (alias: `bbox`) | `[west, south, east, north]` in lng/lat. **Required.** |
| `urlTimeParam` | Template such as `TIME={time}` to refresh the URL on the global time control. |

```json
{
  "id": "imd-satellite",
  "type": "img",
  "title": "INSAT-3DR IR1",
  "url": "https://amche-atlas-production.up.railway.app/proxy?url=https://mausam.imd.gov.in/Satellite/rswmo_ir1.jpg&referer=https://mausam.imd.gov.in/",
  "bounds": [44.5, -15.8, 113, 48.5],
  "attribution": "India Meteorological Department"
}
```

### `raster-style-layer` — Existing raster style layer

Toggles a raster layer already present in the base Mapbox style. Use when the basemap style ships a raster source you want to expose as a toggle (e.g. Mapbox Satellite).

| Field | Notes |
|---|---|
| `styleLayer` | Layer ID inside the base style to toggle. **Required.** |

```json
{
  "id": "satellite-imagery",
  "type": "raster-style-layer",
  "title": "Satellite",
  "styleLayer": "mapbox-satellite"
}
```

### `layer-group` — Grouped toggle

Bundle multiple existing layer IDs under one user-facing toggle. The child layers are referenced by ID and may live in any other atlas.

| Field | Notes |
|---|---|
| `groups` | Array of child references. Each child is `{ id, title, attribution?, location? }`. **Required.** |

```json
{
  "id": "slope",
  "type": "layer-group",
  "title": "Slope (DEM)",
  "description": "Slope classification from multiple DEM sources.",
  "legendImage": "assets/map-layers/goa/legend-slope.png",
  "groups": [
    { "id": "nasadem-30-m", "title": "NASA NASADEM 30m", "location": "Goa" },
    { "id": "cartodem-2-5-m", "title": "ISRO CartoDEM 2.5m", "location": "Bardez" }
  ]
}
```

---

## Architecture

### Two-Phase Parameter Processing

URL parameters are processed in two distinct phases:

**Phase 1 — Startup config (before map creation)**
Handled in `js/map-init.js` → `loadConfiguration()`.
Only `atlas` and `layers` are processed here because they determine which config file to load and which layers to initialize. This runs before the Mapbox map object exists.

**Phase 2 — Runtime apply (after map load)**
Handled in `js/url-manager.js` → `applyURLParameters()`.
All other parameters (`terrain`, `geolocate`, `q`, `selected`, etc.) are applied after the map and layer controls are fully initialized. This is triggered by the `layersInitialized` event in `map-init.js`.

### Key Files

| File | Role |
|------|------|
| `js/url-manager.js` | Central URL management class. Reads parameters on load (`applyURLParameters`), writes parameters on state change (`_performURLUpdate`), and exposes `updateXxxParam()` methods for each parameter. All URL reads and writes go through this class at runtime. |
| `js/map-init.js` | Startup only. Handles `atlas` and `layers` in `loadConfiguration()` before the map exists. Also sets up the `URLManager` instance and wires it to the layer control and state manager. |
| `js/map-utils.js` → `URLUtils` | Static helpers: `getUrlParameter(name)`, `parseLayersFromUrl(str)`, `needsURLPrettification()`. Used by both phases. |
| `js/layer-order-manager.js` | Centralizes layer order logic. `urlOrderToMapOrder()` and `mapOrderToUrlOrder()` are used by `url-manager.js` when serializing the `layers` parameter. |
| `js/terrain-3d-control.js` | Calls `window.urlManager.updateTerrainParam()`, `updateAnimateParam()`, `updateFogParam()`, `updateWireframeParam()`, `updateTerrainSourceParam()`, `updateFovParam()`, `updateBearingParam()`, `updatePitchParam()`, `updateSoundParam()` when terrain state changes. |
| `js/map-search-control.js` | Calls `window.urlManager.updateSearchParam()` when the search query changes. |
| `js/map-export-control.js` | Calls `window.urlManager.updateExportParam()` when export settings change. |
| `js/map-feature-control-iframe.js` | Calls `window.urlManager.updateURL({ updateSelections: true, updateLayers: true })` after feature selections change. Calls `window.urlManager.updateCompareParam()` when swipe-comparison is toggled. Contains the map click handler that `applyLocationClickFromURL()` fires into. |
| `js/map-mask-manager.js` | Owns `?mask=` (see [`mask`](#mask)). Builds the world-minus-polygons cutout for the atlas's `mask` layer from `querySourceFeatures` on the target layer, rebuilding it on every map `idle` (camera moves change which tiles are loaded), and calls `window.urlManager.updateMaskParam()` when the masked layer changes. Instantiated as `window.maskManager` in `map-init.js`. |
| `js/map-layer-controls.js` | Calls `window.urlManager.onLayersChanged()` when layer visibility or opacity changes. |
| `js/dynamic-layer-shorthand.js` | Parses and expands the `type:id` dynamic layer shortcuts (see [Dynamic layer shortcuts](#dynamic-layer-shortcuts)), dispatching via `layer-source-resolver.js`'s `DYNAMIC_SHORTHAND_PROVIDERS` table. `parseDynamicLayerShorthandString()` is called from `map-utils.js` and `url-manager.js` while splitting `?layers=`; `isDynamicLayerShorthand()`/`expandDynamicLayerShorthand()` are called from `map-init.js`'s per-layer loop in `loadConfiguration()`. |
| `js/layer-source-resolver.js` | Single place that detects a pasted URL's source type (`detectLayerSourceType()`) and resolves it into a layer config (`resolveLayerSource()`) — used by both `map-creator.js`'s "Add Layer" URL box and `dynamic-layer-shorthand.js`'s shortcut dispatcher. Wraps the per-service API modules below plus WMS/GeoPackage/Shapefile/GeoJSONL/CSV/indianopenmaps/Mapbox-tileset/tile-template handling. A handful of formats (a multi-layer atlas JSON, a Google Sheet with several tabs) return `{status:'needs-input', kind, ...}` instead of a config — the caller's own picker UI re-resolves with the pick supplied via `urlOptions`. |
| `js/allmaps-url-api.js`, `js/mapwarper-url-api.js`, `js/osm-url-api.js`, `js/stac-url-api.js` | One module per external service backing the dynamic layer shortcuts — each resolves an ID/URL into a full layer config via that service's API. Wrapped by `layer-source-resolver.js`, not called directly by `map-creator.js`/`dynamic-layer-shorthand.js` anymore. |

### URL Write Flow

When any component changes state, it calls a method on `window.urlManager`. The call is debounced 300ms in `updateURL()` then executed in `_performURLUpdate()`:

1. `_performURLUpdate()` collects the new value for the parameter being changed
2. All other currently-set parameters are **preserved** from `window.location.search`
3. A clean, human-readable URL is assembled manually (without `URLSearchParams` encoding the `layers` value)
4. `window.history.replaceState()` updates the browser URL
5. A `urlUpdated` custom event is dispatched for other components (e.g., the share button)

The `layers` parameter is intentionally kept unencoded (commas and braces appear as-is) for readability. All other parameters use standard encoding where needed.

### URL Read Flow (on load)

```
index.html loads
  → splash-screen-manager.js: reads atlas/layers to show correct splash screen
  → map-init.js loadConfiguration(): reads atlas + layers to build config object
  → map-init.js initializeMap(): creates Mapbox map, initializes controls
  → layersInitialized event fires
  → url-manager.js applyURLParameters(): applies terrain, geolocate, q, selected, compare, mask, zoomTo
```

The `layersInitialized` event is the handoff point between Phase 1 and Phase 2.

---

## Adding a New URL Parameter

To add a new parameter (e.g., `?foo=bar`), touch these locations in order:

### 1. `js/url-manager.js` — `applyURLParameters()`

Parse the value and add it to the early-return guard:

```javascript
const fooParam = urlParams.get('foo');

// Add to the early-return guard:
if (!layersParam && ... && !fooParam) { return false; }

// Add handling after the existing blocks:
if (fooParam && window.someControl) {
    applied = true;
    window.someControl.setFoo(fooParam);
}
```

### 2. `js/url-manager.js` — `_performURLUpdate()`

Declare a local variable, detect changes, and emit the value:

```javascript
let fooParam = null;

// Detect change:
if (options.foo !== undefined) {
    const currentFooParam = urlParams.get('foo');
    if (options.foo) {
        fooParam = options.foo.toString();
        if (currentFooParam !== fooParam) hasChanges = true;
    } else {
        if (currentFooParam !== null) hasChanges = true;
    }
}

// Emit (in the URL assembly block — add to otherParams.delete() list too):
otherParams.delete('foo');
const currentFoo = fooParam || (options.foo === undefined ? urlParams.get('foo') : null);
if (currentFoo) { params.push('foo=' + currentFoo); }
```

### 3. `js/url-manager.js` — add a named update method

```javascript
updateFooParam(value) {
    this.updateURL({ foo: value, updateLayers: false });
}
```

### 4. The component that owns the state

Call `window.urlManager.updateFooParam(value)` whenever the state changes:

```javascript
// e.g., in js/some-control.js
if (window.urlManager) {
    window.urlManager.updateFooParam(this._fooValue);
}
```

### If the parameter must affect config loading (like `atlas` or `layers`)

Also edit `js/map-init.js` → `loadConfiguration()` to read and act on it before the map is created. Use `URLUtils.getUrlParameter('foo')` for consistency.

---

## Adding a New Layer Type

When you add support for a new `type` value (e.g. `cog`, `pmtiles`, ...), touch every location in this list and update [Layer Source Formats](#layer-source-formats) in the same change:

### 1. `js/mapbox-api.js` — add the type to all five dispatch switches

```javascript
// createLayerGroup
case 'mytype': return this._createMyTypeLayer(groupId, config, visible);
// updateLayerGroupVisibility
case 'mytype': return this._updateMyTypeLayerVisibility(groupId, config, visible);
// removeLayerGroup
case 'mytype': return this._removeMyTypeLayer(groupId, config);
// updateLayerOpacity
case 'mytype': return this._updateMyTypeLayerOpacity(groupId, config, opacity);
// getLayerGroupIds — return the actual map layer IDs the type owns
case 'mytype': return [`mytype-layer-${groupId}`].filter(id => this._map.getLayer(id));
```

Implement the four `_createMyTypeLayer` / `_updateMyTypeLayerVisibility` / `_removeMyTypeLayer` / `_updateMyTypeLayerOpacity` methods following the existing TMS / WMS structure.

### 2. `js/layer-order-manager.js` — set the layer slot

Add the type to the appropriate slot bucket in `getInsertPosition()`:

```javascript
if (['tms', 'wmts', 'wms', 'cog', 'mytype', ...].includes(type)) return 'bottom';
```

Vector-like types (querying features, sitting between basemap and labels) should return `null` (default middle slot) instead.

### 3. `docs/API.md` — document the type

**This step is non-negotiable.** Add a `### `mytype` — Title` subsection under [Layer Source Formats](#layer-source-formats) including:

- A one-line description of what it loads.
- A table of required + optional fields (mark which are required).
- A complete JSON example pulled from a real atlas config when possible.
- Any external dependencies (CDN scripts, server requirements like Range-request support, browser API requirements, etc).

Also bump the type list in the [Common Properties](#common-properties) table.

### 4. (If applicable) `index.html` / new ES modules

If the new type needs a CDN library or a Mapbox `TileProvider` module, document it in the type's section so the next person doesn't have to dig through the source.

---

## Technical Notes

### Parameter Persistence
- URL parameters are debounced (300ms) to prevent excessive history entries
- Browser back/forward buttons restore previous map states via `popstate` → `applyURLParameters()`
- Parameters are preserved during map interactions

### Feature ID Resolution
The `selected` parameter uses feature IDs in this priority order:
1. `feature.id` (if available in the data source)
2. `feature.properties.id`
3. `feature.properties.fid` (common in vector tiles)
4. Other layer-specific identifiers

When creating deep links, use the IDs directly from your data source.

### URL Encoding
- Layer IDs and simple values are not URL-encoded for readability
- Special characters in JSON objects are automatically encoded
- Semicolons and colons in the `selected` parameter are not encoded
- `URLUtils.needsURLPrettification()` detects and fixes inadvertently encoded URLs on load
