# Amche Atlas Logo Proposals (Issue #189)

Fresh, hand-crafted vector SVG logo concepts created for **Amche Atlas (`amche.in`)** in response to [Issue #189](https://github.com/publicmap/amche-atlas/issues/189).

## Design Rationale & Project Identity

**Amche Atlas** (*"amche"* meaning *"ours"* in Konkani) is an open, community-built web GIS and public-interest mapping platform made in Goa for the world. The existing `icon-512x512.png` depicts a red map pin surrounded by four community figures, but its hand-textured, AI-generated detail becomes muddy at small favicon/app-icon sizes and crowds the corners of the square canvas.

These three proposals translate that heritage into clean, scalable geometric vector marks built around a Goa / Konkan palette:

| Color Role | Hex | Inspiration |
| :--- | :--- | :--- |
| Laterite Terracotta | `#C8432B` | Goan laterite stone & red earth |
| Deep Laterite | `#B03620` | Shaded terracotta facet |
| Coastal Teal | `#0E6E78` | Arabian Sea & Zuari estuary |
| Deep Konkan Teal | `#0A4F57` | Deep coastal waters & high-contrast anchor |
| Warm Sand Cream | `#F7F1E3` | Konkan sand & clean negative-space contrast |

All three concepts avoid tiny text, raster embeds, and complex gradients so they stay crisp from `16×16` / `32×32` browser favicons up to `512×512` PWA/app icons and print banners.

## Concept Comparison

| Concept | 512×512 Preview | 32×32 Preview | Design Summary |
| :--- | :---: | :---: | :--- |
| **1. Laterite Pin**<br>`concept-1-laterite-pin/` | <img src="./concept-1-laterite-pin/logo-512x512.png" alt="Concept 1: Laterite Pin (512x512)" width="144" height="144" /> | <img src="./concept-1-laterite-pin/logo-32x32.png" alt="Concept 1: Laterite Pin (32x32)" width="32" height="32" /> | Geometric laterite-terracotta map pin enclosing a 4-arc coastal teal community ring and central beacon — directly honoring the original red-pin + four-collaborators identity with bold, modern geometry. |
| **2. Folded Atlas**<br>`concept-2-folded-atlas/` | <img src="./concept-2-folded-atlas/logo-512x512.png" alt="Concept 2: Folded Atlas (512x512)" width="144" height="144" /> | <img src="./concept-2-folded-atlas/logo-32x32.png" alt="Concept 2: Folded Atlas (32x32)" width="32" height="32" /> | Three-panel accordion-folded community map sheet in laterite terracotta, warm cream, and coastal teal anchored by a clean central waypoint pin. Instantly communicates "atlas / multi-layer map." |
| **3. Konkan Contour**<br>`concept-3-konkan-contour/` | <img src="./concept-3-konkan-contour/logo-512x512.png" alt="Concept 3: Konkan Contour (512x512)" width="144" height="144" /> | <img src="./concept-3-konkan-contour/logo-32x32.png" alt="Concept 3: Konkan Contour (32x32)" width="32" height="32" /> | Minimalist organic topographic elevation rings in deep Konkan teal and warm cream surrounding a central laterite-terracotta community waypoint — ultra-legible at `32×32` favicon scale on both light and dark tabs. |

Each concept directory contains:
- `logo.svg` — Editable, standalone vector source (`viewBox="0 0 512 512"`, transparent background, no raster embeds or scripts)
- `logo-512x512.png` — Exact `512×512` RGBA transparent PNG export
- `logo-32x32.png` — Exact `32×32` RGBA transparent PNG export for favicon / small-size review

## Google Play 30% Material3 Expressive Safe-Zone Compliance

As noted in Issue #189, Google Play's Material3 Expressive app-icon mask increased corner radius from **20% to 30%** (effective March 31, 2026). On a `512×512` canvas, a 30% corner radius (`r = 153.6px`) curves inward across all four corners.

Every concept in this directory is intentionally composed with generous safe-zone padding:
- **Concept 1 (Laterite Pin)**: Artwork spans `x ∈ [96, 416]`, `y ∈ [54, 458]`, tapering away from all four corners.
- **Concept 2 (Folded Atlas)**: Artwork spans `x ∈ [80, 436]`, `y ∈ [84, 428]`, with rounded outer corners staying well inside the 30% corner-radius arcs.
- **Concept 3 (Konkan Contour)**: Organic medallion spans roughly `x ∈ [66, 446]`, `y ∈ [66, 446]`, fitting cleanly inside both 30% squircle and circular adaptive-icon masks.

No focal geometry is clipped under 30% rounded-square, squircle, or circular icon masks.

## Production Branding Note

Production assets (`assets/img/favicon.ico`, `assets/img/icon-512x512.png`, `assets/img/icon-192x192.png`, and web manifests) were **intentionally left unchanged** in this PR so maintainers and the community can review, compare, and select a preferred direction before swapping live site branding.

## License

All vector sources and rendered PNG exports in `assets/img/logo-proposals/` are original works contributed under the repository's **MIT License** and are additionally dedicated to the public domain under **CC0 1.0 Universal** for unrestricted reuse across Amche Atlas properties.
