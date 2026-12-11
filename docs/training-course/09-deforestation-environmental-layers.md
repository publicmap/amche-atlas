# Module 9: Exploring Deforestation and Environmental Layers

[← Previous: Importing KML from Google Earth](./08-importing-kml-google-earth.md) | [Course Overview](./README.md) | [Next: Sharing Locations and Map Views →](./10-sharing-locations-map-views.md)

## Learning Objective

By the end of this module, you will be able to combine satellite imagery, forest cover maps, notified private forests, wetlands, Eco-Sensitive Area (ESA) layers, and NASA thermal/fire datasets on Amche Atlas to investigate tree-felling, hill-cutting, and ecological impacts.

## Prerequisites

- Familiarity with toggling layers and opacity ([Module 5](./05-regional-plans-restrictions.md)) and switching or browsing atlases ([Module 1](./01-introduction.md)).

## Step-by-Step Instructions

1. Open [https://amche.in/?atlas=goa](https://amche.in/?atlas=goa) and navigate to the area you want to investigate.
2. Turn on key **Goa ecological and forest layers** from the **Layer List**:
   - `private-forests` (**Notified Private Forests**): Private forest parcels identified by the Thomas and Araujo expert committees.
   - `forest-cover` (**Forest Cover Map of Goa**), `forest-type` (**Forest Type Map of Goa**), and `forest-2007` (**Forest Map Of Goa 2007**): Forest cover classification and Forest Department jurisdiction maps.
   - `esa` (**Goa Area ESA Village (2026 Draft)**): Villages listed under Eco-Sensitive Area draft notifications.
   - `notified-wetlands` (**Notified Wetlands**) and `notified-wetland-plots` (**Notified Wetlands Plots**): Wetlands notified by the Goa State Wetland Authority along with their 50 m buffer zones and 10 m zones of influence.
   - `proposed-tiger-reserve` (**Proposed Tiger Reserve for Goa**) and `wildlife-zonation-map` (**Zonation Map of Protected Areas**): Wildlife habitat and protected area zonation maps.
   - `2025-water-body-atlas` (**Water Body Atlas 2025**) and `aqi` (**Air Quality**): Surveyed springs/lakes and live air quality sensors.
3. Overlay `plots` and `mapbox-satellite` to check whether a cleared hillside or construction site falls inside a notified private forest, wetland buffer, or ESA village.
4. **Compare historical and national environmental datasets:** Open the **Map Browser** (`Ctrl+B`) or load layers from the **India** and **NASA** atlases:
   - From the India atlas (`?atlas=india`): `forests` (Reserve Forests), `esz` (Eco Sensitive Zones), `wgeep-esa` (Western Ghats Eco-Sensitive Areas, 2011), `wildlife-reserve` (Wildlife Reserves and Corridors), `landcover-2012-sisdp` vs. `landcover-2023-sisdp` (land-cover comparison), and `corona` (1965–1980 historical satellite imagery).
   - From the NASA atlas (`?atlas=nasa`): `viirs-thermal-anomalies-375m` (Fires and Thermal Anomalies) and `modis-terra-truecolor` (NASA MODIS True Color).
5. Use the **swipe comparison** (`?compare=<layer-id>`) or adjust layer opacity to compare older forest/land-cover maps against current `mapbox-satellite` imagery.
6. Click any vector feature (such as a `private-forests` parcel, `notified-wetland-plots`, or `esa` village) to record its exact attributes from the Feature Inspector.

## Practical Example

**Investigate forest and ecological overlap around Mollem / Western Ghats villages:**

1. Open [https://amche.in/?atlas=goa&layers=local-body,plots,private-forests,esa,proposed-tiger-reserve,mapbox-satellite](https://amche.in/?atlas=goa&layers=local-body,plots,private-forests,esa,proposed-tiger-reserve,mapbox-satellite).
2. Search for `Mollem` (or another Western Ghats village) in the search box.
3. Toggle `forest-cover` on and off, and adjust its opacity to compare mapped forest cover with current `mapbox-satellite` imagery.
4. Switch to the India atlas to compare 2010–2012 vs. 2016–2023 land cover:
   [https://amche.in/?atlas=india&layers=forests,wgeep-esa,landcover-2023-sisdp,mapbox-satellite](https://amche.in/?atlas=india&layers=forests,wgeep-esa,landcover-2023-sisdp,mapbox-satellite)

## Expected Outcome

You can cross-check any site in Goa against notified private forests, wetland buffers, ESA villages, wildlife zonation, and multi-year land-cover/satellite layers to document potential deforestation or ecological encroachment.

## Common Mistakes

- **Assuming satellite imagery is live from today:** Base satellite tiles (`mapbox-satellite`) may be several months to a couple of years old. Always check ground photos, dated NASA imagery (`modis-terra-truecolor`), or field visits when documenting recent clearing.
- **Checking only one forest layer:** Reserve forests (`forests`), notified private forests (`private-forests`), and Eco-Sensitive Areas (`esa` / `wgeep-esa`) are separate legal categories. Check all relevant layers before concluding a site has no ecological protection.
- **Stacking multiple opaque raster layers together:** Raster layers like `forest-cover`, `forest-type`, and `forest-2007` will hide each other if all are enabled at 100% opacity. Enable one raster at a time or lower opacity.

## Official Links and Resources

- **Amche Atlas Environmental & Protected Area Layers:** [docs/1_intro.en.md](../1_intro.en.md)
- **URL API for Multi-Layer Comparisons:** [docs/API.md](../API.md)
- **FOSS4G Asia 2026 Presentation:** [YouTube Talk](https://www.youtube.com/watch?v=vMKzTRkCTLo)
- **Goa Foundation Public Workshop:** [Instagram Highlight](https://www.instagram.com/goa.foundation/p/DSCGElMDP00/)

---

[← Previous: Importing KML from Google Earth](./08-importing-kml-google-earth.md) | [Course Overview](./README.md) | [Next: Sharing Locations and Map Views →](./10-sharing-locations-map-views.md)
