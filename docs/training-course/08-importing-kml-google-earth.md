# Module 8: Importing KML Data from Google Earth

[← Previous: Importing Printed Maps (MapWarper)](./07-importing-printed-maps-mapwarper.md) | [Course Overview](./README.md) | [Next: Exploring Deforestation and Environmental Layers →](./09-deforestation-environmental-layers.md)

## Learning Objective

By the end of this module, you will be able to export placemarks, paths, or site boundaries from Google Earth as a `.kml` file, import that KML into Amche Atlas using Map Creator, and overlay it with Goa's survey plots, Regional Plan, and regulatory layers.

## Prerequisites

- A `.kml` file exported from Google Earth (or a public web link ending in `.kml`).
- Basic familiarity with Amche Atlas layers ([Module 1](./01-introduction.md)).

## Step-by-Step Instructions

### 1. Export a `.kml` File from Google Earth
1. Open [Google Earth](https://earth.google.com/web/) (or Google Earth Pro on desktop).
2. Draw or select the **Placemarks** (points), **Paths** (lines), or **Polygons** (site boundaries) you want to analyze.
3. Export your project or folder as a **`.kml`** file (note: if Google Earth offers `.kmz`, choose **`.kml`**—a `.kmz` is simply a compressed `.zip` archive containing a `doc.kml` file inside).

### 2. Import Your `.kml` File into Amche Atlas
1. Open **Amche Atlas Map Creator** at [https://amche.in/map-creator.html](https://amche.in/map-creator.html).
2. Choose either method to load your KML:
   - **Local file upload:** Click **Upload Files** and select your `.kml` file from your computer or phone. Amche Atlas automatically converts KML placemarks, lines, and polygons into GeoJSON in your browser.
   - **Hosted URL (recommended for sharing):** Paste a public link to a `.kml` file directly into the URL input box.
3. Preview the converted data (you can also inspect or download the converted GeoJSON via **Download GeoJSON** if needed).
4. Give your layer a clear title and style (color/opacity) and add it to the map.
5. Amche Atlas opens your layer on top of the active atlas. Turn on `plots`, `2021-regional-plan`, `slope`, or `2019-czmp-lines` in the **Layer List** to cross-check your Google Earth boundary against official regulatory overlays.

### 3. Understand Local vs. Shareable Uploads
- **Uploaded local `.kml` files stay in your browser only** (stored temporarily in browser storage). They are ideal for private analysis, but another person opening your link will not see a file stored only on your computer.
- **To share your KML layer with others**, host the `.kml` or converted `.geojson` file at a public URL (such as a GitHub Gist or public web host) and load it via its URL in Map Creator.

## Practical Example

**Test importing a sample KML file using Map Creator:**

1. Open [https://amche.in/map-creator.html](https://amche.in/map-creator.html).
2. Click the **KML** format chip to test with a ready-made sample KML URL (or click **Upload Files** to pick your own `.kml` exported from Google Earth).
3. Review the preview and click to add the layer to Amche Atlas.
4. Once on the map, click any imported placemark or polygon to verify that its name and description appear in the **Feature Inspector**.

## Expected Outcome

Your Google Earth points, paths, and site boundaries appear accurately on Amche Atlas, ready to be cross-checked against Goa's cadastral plots, Regional Plan, slope zones, and CRZ layers.

## Common Mistakes

- **Uploading a `.kmz` file directly:** `.kmz` is a zipped file. If you have a `.kmz`, rename it to `.zip`, extract the `.kml` file inside (usually named `doc.kml`), and upload that `.kml` file instead.
- **Sharing a link after a local file upload:** Local uploads are kept in your browser only. If you send the browser URL to a colleague, they will not see your local file unless you host the `.kml`/`.geojson` online and load it by URL.
- **Drawing polygons hastily at low zoom in Google Earth:** Boundaries traced while zoomed far out can be off by 10–30 meters. Zoom in closely when tracing plots or project sites in Google Earth.

## Official Links and Resources

- **Amche Atlas Map Creator:** [https://amche.in/map-creator.html](https://amche.in/map-creator.html)
- **Google Earth Web:** [https://earth.google.com/web/](https://earth.google.com/web/)
- **GeoJSON & KML Layer Documentation:** [docs/API.md](../API.md)
- **Amche Atlas Source Repository:** [https://github.com/publicmap/amche-atlas](https://github.com/publicmap/amche-atlas)

---

[← Previous: Importing Printed Maps (MapWarper)](./07-importing-printed-maps-mapwarper.md) | [Course Overview](./README.md) | [Next: Exploring Deforestation and Environmental Layers →](./09-deforestation-environmental-layers.md)
