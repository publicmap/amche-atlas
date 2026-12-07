# Module 1: Introduction to Amche Atlas

[← Course Overview](./README.md) | [Next: Navigating the Map →](./02-navigating-the-map.md)

## Learning Objective

By the end of this module, you will understand what Amche Atlas is, what kinds of public maps it brings together, how the main interface is laid out, and how to turn map layers on and off.

## Prerequisites

- A computer, tablet, or smartphone with a modern web browser (Chrome, Firefox, Safari, or Edge).
- An internet connection.
- No account, login, or GIS software is required.

## Step-by-Step Instructions

1. Open [https://amche.in](https://amche.in) in your web browser.
2. When the welcome screen appears, read the quick overview and close it by clicking the close button or pressing `x` on your keyboard (you can reopen it anytime by clicking the menu or pressing `?`).
3. Look at the main areas of the screen:
   - **Map Canvas:** The interactive map occupying the screen, showing satellite imagery (`mapbox-satellite`) and default overlays such as `local-body`, `plots`, `2019-czmp-lines`, `2019-czmp-khazan`, and `2021-regional-plan`.
   - **Search Box (top):** Lets you search for towns, landmarks, coordinates, or Goa village survey numbers. Press `/` to jump straight into the search box.
   - **Layer Controls (`Layer List`):** Lists all available map layers grouped by category (Boundaries, Development Plans, Regulatory, Government Publications, and more). Press `Ctrl+L` to focus the layer controls.
   - **Map Controls (corner buttons):** Zoom in (`+`), zoom out (`-`), compass/north reset, **Geolocate** (GPS), 3D terrain toggle, and **Share**.
4. Open the **Layer List** panel and scroll through the categories to see what data is available.
5. Toggle a layer on by checking its box (for example, `mapbox-streets` or `local-body`) and toggle it off by unchecking it.
6. Click directly on any feature on the map (such as a village boundary or survey plot) to open the **Feature Inspector**, which displays attribute details for every active inspectable layer at that point.
7. Press `Ctrl+B` (or open the Map Browser) to see other regional atlases available beyond Goa—such as India, Mumbai, Chennai, Bengaluru, and NASA Earth observation datasets.

## Practical Example

**Explore Panaji's administrative and plot context:**

1. Open [https://amche.in](https://amche.in).
2. Close the welcome screen (`x`).
3. In the search box, type `Panaji` and select the result to center the map on the city.
4. In the **Layer List**, make sure `local-body`, `plots`, and `mapbox-satellite` are checked.
5. Click anywhere on the map in Panaji to inspect the local body name (Corporation of the City of Panaji) and the underlying survey plot details.

You can also open this view directly with a pre-configured link:
[https://amche.in/?atlas=goa&layers=local-body,plots,mapbox-satellite](https://amche.in/?atlas=goa&layers=local-body,plots,mapbox-satellite)

## Expected Outcome

You can open Amche Atlas, recognize the Search Box, Layer List, and Feature Inspector, switch layers on and off, and inspect basic details of any clicked location on the map.

## Common Mistakes

- **Leaving too many opaque layers turned on at once:** Raster layers (such as scanned plans or satellite imagery) can cover layers underneath them. Turn off layers you are not actively reading or lower their opacity slider in the Layer List.
- **Clicking before zooming in enough:** Detailed layers like `plots` only render clearly when zoomed in closer to village or neighborhood level. Zoom in first if you do not see plot boundaries.
- **Treating Amche Atlas as a legal certificate:** Amche Atlas is a citizen reference tool. Always verify land boundaries and zoning with certified government documents before making legal or financial decisions.

## Official Links and Resources

- **Amche Atlas Live App:** [https://amche.in](https://amche.in)
- **Repository Introduction:** [docs/1_intro.en.md](../1_intro.en.md)
- **Atlas Controls Reference:** [docs/2_controls.en.md](../2_controls.en.md)
- **Video Walkthrough by Frederick (FN) Noronha:** [YouTube Tutorial](https://www.youtube.com/watch?v=d0oizrZeAag)
- **FOSS4G Asia 2026 Presentation:** [YouTube Talk](https://www.youtube.com/watch?v=vMKzTRkCTLo)
- **Source Code & Issue Tracker:** [github.com/publicmap/amche-atlas](https://github.com/publicmap/amche-atlas)

---

[← Course Overview](./README.md) | [Next: Navigating the Map →](./02-navigating-the-map.md)
