# Module 7: Importing Printed Maps Using MapWarper

[← Previous: Slope and CRZ Information](./06-slope-and-crz.md) | [Course Overview](./README.md) | [Next: Importing KML Data from Google Earth →](./08-importing-kml-google-earth.md)

## Learning Objective

By the end of this module, you will be able to take a scanned paper map or site plan (such as a panchayat map, historical chart, or project layout), align it to real-world coordinates using MapWarper and the Amche Warper tool, and load it directly inside Amche Atlas.

## Prerequisites

- A clear digital image (`.jpg`, `.png`, or `.tif`) of a printed map or plan.
- A free account on [https://mapwarper.net](https://mapwarper.net).
- Basic familiarity with Amche Atlas layers ([Module 1](./01-introduction.md)).

## Step-by-Step Instructions

### 1. Upload Your Scanned Map to MapWarper
1. Visit [https://mapwarper.net](https://mapwarper.net) and sign in (or create a free account).
2. Click **Upload Map** and upload your scanned map image (give it a clear title, source, and year so others can understand it).
3. Once uploaded, copy the MapWarper page URL—it looks like `https://mapwarper.net/maps/<ID>` (for example, `https://mapwarper.net/maps/95676`).

### 2. Georeference (Align) the Map Using Control Points
You can georeference directly on MapWarper or use Amche Atlas's dedicated georeferencer at [https://amche.in/warper/](https://amche.in/warper/):
1. Open [https://amche.in/warper/](https://amche.in/warper/) and click **Mapwarper Login** to connect your MapWarper account.
2. Paste your MapWarper URL into the input bar and click **Load**.
   - The **left panel** shows your **Source Map** (the scanned image).
   - The **right panel** shows the **Reference Map** with Goa overlays (`Local Body Boundaries (Goa)`, `Cadastral Plot Boundaries`, and `Mapbox Satellite`) to help you match exact corners.
3. Switch to **1 - Add Control Point** (or press `1` on your keyboard):
   - Click a distinct, permanent landmark on the **Source Map** (such as a road junction, bridge corner, church, or survey plot corner).
   - Click the exact same landmark on the **Reference Map**.
4. Repeat to add **at least 3 well-spaced control points** spread across different corners of the map (5–8 points give even better accuracy). Use `2` to move a point, `3` to pan, and `4` to delete a selected point.
5. Check the **Error %** column in the Control Points table at the bottom to spot and adjust any misaligned point.
6. Click **Save** under the MapWarper section to sync your control points and warp (rectify) the map. Toggle **Warped Map** in Overlay Layers to preview the alignment.

### 3. Load Your Rectified Map in Amche Atlas
You have two easy ways to view your warped map inside Amche Atlas:
- **Via Map Creator:** Open [https://amche.in/map-creator.html](https://amche.in/map-creator.html), paste your `https://mapwarper.net/maps/<ID>` link into the URL box, and add it to the map. Amche Atlas automatically fetches the title, attribution, and tiles from MapWarper.
- **Via URL Shorthand:** Open `https://amche.in/?layers=mapwarper:<ID>,plots,mapbox-satellite` directly in your browser (replace `<ID>` with your numeric MapWarper map ID).

You can also browse existing community-georeferenced Goa maps by enabling the `community-maps` layer in the Goa atlas.

## Practical Example

**Load an existing MapWarper map alongside Goa survey plots:**

1. Open [https://amche.in/map-creator.html](https://amche.in/map-creator.html) and click the **MapWarper** sample pill (which loads `https://mapwarper.net/maps/95676`), or open the direct URL shorthand:
   [https://amche.in/?atlas=goa&layers=plots,mapwarper:95676,mapbox-satellite](https://amche.in/?atlas=goa&layers=plots,mapwarper:95676,mapbox-satellite)
2. Lower the opacity of the warped map in the Layer List to check how its features line up against today's satellite imagery and survey plot boundaries.
3. Also try enabling `community-maps` in the Goa atlas to explore sketches and plans already georeferenced by Goa community members.

## Expected Outcome

Your scanned paper map is rectified to real-world coordinates and appears as a semi-transparent, zoomable overlay on top of Amche Atlas's satellite imagery and survey plots, with a shareable URL.

## Common Mistakes

- **Placing all control points in one small corner or in a straight line:** Control points clustered together cause severe stretching across the rest of the map. Spread them wide around all four corners and the center.
- **Picking moving or ambiguous landmarks:** Avoid using tree canopies, parked vehicles, or shorelines that shift with tides. Use permanent road intersections, historic buildings, bridges, or crisp cadastral corners.
- **Uploading a blurry or skewed phone photo:** Photographing a paper map at an angle introduces perspective distortion. Scan the map flat or photograph it straight down in even lighting before uploading to MapWarper.
- **Trying to upload a raw `.jpg` / `.png` directly to Map Creator expecting it to auto-align:** Plain images have no geographic coordinates; they must be georeferenced on MapWarper first.

## Official Links and Resources

- **Amche Warper Georeferencing Tool:** [https://amche.in/warper/](https://amche.in/warper/)
- **MapWarper Platform:** [https://mapwarper.net](https://mapwarper.net)
- **Amche Atlas Map Creator:** [https://amche.in/map-creator.html](https://amche.in/map-creator.html)
- **Dynamic `mapwarper:<id>` URL API:** [docs/API.md](../API.md)

---

[← Previous: Slope and CRZ Information](./06-slope-and-crz.md) | [Course Overview](./README.md) | [Next: Importing KML Data from Google Earth →](./08-importing-kml-google-earth.md)
