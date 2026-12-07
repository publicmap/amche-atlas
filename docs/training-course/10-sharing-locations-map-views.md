# Module 10: Sharing Locations and Map Views

[← Previous: Deforestation & Environmental Layers](./09-deforestation-environmental-layers.md) | [Course Overview](./README.md)

## Learning Objective

By the end of this module, you will be able to copy and share exact Amche Atlas views—including the map center, zoom level, 3D tilt, active layers, opacity, selected markers, and swipe-compare sliders—so anyone opening your link sees the exact same map.

## Prerequisites

- Familiarity with selecting features and configuring layers from Modules 1–9.

## Step-by-Step Instructions

1. Set up the exact map view you want to share:
   - Pan and zoom to the location of interest.
   - Turn on only the layers relevant to your point (for example, `local-body`, `plots`, `2021-regional-plan`, and `mapbox-satellite`).
   - Adjust any layer's opacity slider if needed.
   - Click on one or more plots or locations to place **selection markers** (hold `Cmd` on macOS or `Ctrl` on Windows/Linux while clicking to select multiple points).
2. Notice how the **browser address bar updates automatically** as you interact with the map:
   - `#zoom/lat/lng` records your exact camera position and zoom.
   - `?atlas=goa` records the active atlas.
   - `?layers=...` records your visible layers and any custom opacity (e.g., `{"id":"2021-regional-plan","opacity":0.6}`).
   - `?markers=lng,lat` records the coordinates of your clicked selection markers so Amche Atlas automatically re-selects those features when the recipient opens the link.
   - `?terrain=1.5&pitch=60&bearing=45` records 3D terrain and camera angle when active.
   - `?compare=<layer-id>` preserves a swipe-comparison slider.
3. Click the **Share** button in the interface (or copy the full URL directly from your browser's address bar).
4. Paste the copied URL into WhatsApp, email, a panchayat representation, a news article, or a research document.
5. **Verify before sending:** Open your copied URL in a new private/incognito browser tab to confirm the recipient will see the exact location, layers, and selected plot you intended.

## Practical Example

**Share a specific plot view with Regional Plan, CRZ hazard lines, and an auto-selected marker:**

1. Open this complete deep link to see how URL parameters work together:
   [https://amche.in/?atlas=goa&layers=local-body,plots,2019-czmp-lines,2019-czmp-khazan,2021-regional-plan,selection,mapbox-admin-lines,mapbox-satellite&selected#16.53/15.604468/73.810136](https://amche.in/?atlas=goa&layers=local-body,plots,2019-czmp-lines,2019-czmp-khazan,2021-regional-plan,selection,mapbox-admin-lines,mapbox-satellite&selected#16.53/15.604468/73.810136)
2. Watch as Amche Atlas loads the specified layers, flies to the hash coordinates, drops a marker at that point, and opens the Feature Inspector automatically.
3. Now try clicking a different plot nearby, clicking **Share**, and opening your new link in a fresh tab to confirm your own custom view is preserved.

## Expected Outcome

You can reliably produce clean, reproducible Amche Atlas links that take colleagues, panchayat officials, journalists, or readers straight to the exact plot, layers, and inspection details you want to highlight.

## Common Mistakes

- **Sharing a link with 10+ unrelated layers enabled:** Extra layers slow down loading on mobile phones and clutter the view for recipients. Turn off layers you do not need before copying the link.
- **Sharing a link after uploading a local file (`.kml`, `.geojson`, `.csv`):** Remember from [Module 8](./08-importing-kml-google-earth.md) that locally uploaded files stay in your browser only. Host custom files at a public URL (or use MapWarper for scanned maps) before sharing.
- **Dropping the `#zoom/lat/lng` hash when copying:** Some chat apps or copy-paste edits accidentally truncate everything after `#`. Always copy the complete URL including the `#zoom/lat/lng` coordinates at the end.

## Official Links and Resources

- **Complete URL API Reference (`atlas`, `layers`, `markers`, `selected`, `compare`, `terrain`):** [docs/API.md](../API.md)
- **Amche Atlas Live App:** [https://amche.in](https://amche.in)
- **Video Walkthrough by Frederick (FN) Noronha:** [YouTube Tutorial](https://www.youtube.com/watch?v=d0oizrZeAag)
- **Course Home:** [Amche Atlas Training Course Overview](./README.md)

---

[← Previous: Deforestation & Environmental Layers](./09-deforestation-environmental-layers.md) | [Course Overview](./README.md)
