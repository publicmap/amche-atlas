# Verna Industrial Development Master Plan — Research & Data Audit

**Issue:** `publicmap/amche-atlas#147`  
**Verification Date:** `2026-12-07`  
**Scope:** Audit publicly verifiable spatial plans and GIS datasets for Verna Industrial Estate (Goa), assess authoritativeness, georeferencing, and licensing, and recommend a safe integration path for Amche Atlas.

---

## Executive Summary

1. **Does a newer publicly verifiable spatial dataset exist beyond the 2006 RDA Goa drawing?**  
   **Yes — for current plot boundaries, estate extents, roads, and designated open spaces, the official Goa Industrial Development Corporation (Goa-IDC) GeoServer (`https://idc.goa.gov.in/geoserver/`) is live and publicly queryable.** It serves georeferenced vector data (WMS 1.3.0 and WFS 2.0.0) covering **all phases (Phases I–IV)** of Verna Industrial Estate (542 plot polygons as of `2026-12-07`), including **18 plots categorized as `Open Space` / `Open space`** totaling **1,678,767.47 sq.m** of physical area.  
   **However, no standalone, publicly downloadable, officially gazetted "Master Plan PDF" newer than 2006 was found on `idc.goa.gov.in`, `tcp.goa.gov.in`, or Goa Gazette portals.** The 2006 RDA Goa image is only an un-georeferenced architectural portfolio rendering of Phase IV, and the community-shared `gofile.io` CAD/PDF links (`25/07/2025` and `Feb 3, 2026`) cannot be independently verified or treated as authoritative government publications.

2. **Publication dates & issuing authorities:**  
   - **Goa-IDC GeoServer (`https://idc.goa.gov.in/geoserver/`):** Operated by Goa Industrial Development Corporation (Government of Goa). Live as of `2026-12-07` (GeoServer web index `Last-Modified: 2025-09-19`). Between February 2026 and December 2026, Goa-IDC refactored its `goa-idc` workspace from per-estate layers (`PLOT_BOUNDARY_VERNA`, etc.) into unified statewide layers (`goa-idc:plots`, `goa-idc:estates`, `goa-idc:roads`, and utility layers).
   - **Feb 2026 Community Extraction (`goa_idc.zip` via `ramSeraph/staging_opendata`):** Extracted from Goa-IDC's GeoServer on `2026-02-01` / `2026-02-02` by collaborator `ramSeraph` using `wmsdump`. Contains identical Verna plot counts (542 features) and open-space physical area (`1,678,767.47 sq.m`) to the live `2026-12-07` WFS layer, plus additional India Industrial Land Bank (IILB) attributes (`IILB_Plot_Type`) that were present in the legacy layer schema.
   - **2006 RDA Goa Drawing (`rdagoa.com`):** Private architectural firm portfolio entry by Ralino de Sousa & Associates (RDA Goa), listing *"Year of Completion: 2006"* for *"Masterplan of Verna Industrial Estate Phase IV"*. Image file `Last-Modified: 2018-12-31`.
   - **Community `gofile.io` Uploads (`ZX9qZX`, `KGWV7T`):** Shared in issue #147 comments on `2025-10-25` (claimed dated `25/07/2025`) and `2026-02-03` by `Spunkyguy1`. No verifiable issuing authority, provenance chain, or stable hosting.
   - **Goa Town & Country Planning (TCP) & Goa Gazette:** `https://tcp.goa.gov.in/` is live, and Goa Gazette (`goaprintingpress.gov.in`) / Goa Legislative Assembly records reference Verna Industrial Estate notifications and plot inventories, but no unified current Verna Master Plan map download was located publicly.

3. **Authoritativeness:**  
   Only the **Goa-IDC GeoServer** (`idc.goa.gov.in/geoserver/`) is an authoritative, primary government spatial source for Verna Industrial Estate. The `ramSeraph` extraction is a reproducible snapshot of that primary source (as of Feb 2026). The 2006 RDA Goa drawing is a secondary, outdated architectural portfolio graphic (Phase IV only). The `gofile.io` DWG/PDF shares are unverified third-party uploads.

4. **Georeferencing & CRS:**  
   - **Goa-IDC GeoServer (live):** Fully georeferenced in native **`EPSG:32643`** (WGS 84 / UTM zone 43N); WFS 2.0.0 supports on-the-fly reprojection to **`EPSG:4326`** via `srsName=EPSG:4326`.
   - **`goa_idc.zip` (Feb 2026):** Already georeferenced in **`EPSG:4326`** (WGS 84 lon/lat GeoJSONL).
   - **2006 RDA Goa JPEG:** **Not georeferenced** (`980x900` JFIF JPEG, no world file or spatial metadata). Manual georeferencing is unnecessary for current analysis and risks presenting outdated 2006 Phase IV geometry as current.
   - **`gofile.io` DWGs:** Claimed to be "geotagged" by the uploader, but unverified and inaccessible anonymously via HTTP/API.

5. **Legal & licensing suitability for Amche Atlas:**  
   - **Goa-IDC GeoServer:** Publicly accessible Indian government GIS endpoint with no authentication wall, **but no explicit open-data license (e.g., GODL / CC-BY) is declared in the WMS/WFS capabilities metadata.** Before publishing derived vector snapshots in Amche Atlas, maintainers should document source attribution clearly and request/confirm open-data reuse permission (or verify coverage under India's National Data Sharing and Accessibility Policy / GODL).
   - **2006 RDA Goa JPEG:** Copyrighted third-party architectural portfolio image on a private firm's website (`rdagoa.com`). **Not suitable** for redistribution or tracing as an official layer in Amche Atlas without permission.
   - **`gofile.io` DWG/PDF:** Unknown copyright/provenance and ephemeral hosting. **Not suitable** for Amche Atlas.

6. **Recommended integration path for Amche Atlas:**  
   **Do not georeference or publish the 2006 RDA Goa image as a current master plan.** Instead, integrate a **versioned, date-stamped static vector snapshot** (GeoJSON or PMTiles in `EPSG:4326`) extracted directly from the live Goa-IDC WFS (`goa-idc:estates`, `goa-idc:plots`, `goa-idc:roads`), because `idc.goa.gov.in/geoserver/` does **not** return `Access-Control-Allow-Origin` CORS headers required for direct browser/MapLibre GL JS loading. Label the layer explicitly as *"Goa-IDC Verna Industrial Estate Plot & Open Space Layout (GIS Snapshot)"* rather than *"Statutory Master Plan"*.

---

## Findings Matrix

| Source | Authority / Provenance | Date / Currency | Spatial Coverage | Georeferenced & CRS | Live Check (`2026-12-07`) | Suitability for Amche Atlas |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Goa-IDC GeoServer** (`idc.goa.gov.in/geoserver/`) | **Primary Government** (Goa-IDC, Govt. of Goa) | Live operational GIS (`index.html` modified `2025-09-19`; schema refactored in 2026) | All 23 Goa-IDC estates; Verna has **542 plots** across Phases I–IV | **Yes** — native `EPSG:32643`; WFS serves `EPSG:4326` on request | `HTTP/2 200` (WMS 1.3.0 & WFS 2.0.0 active; no CORS headers) | **Primary recommended source** (via static snapshot; clarify reuse license) |
| **`ramSeraph/staging_opendata` & `goa_idc.zip`** | Community extraction of Goa-IDC GeoServer | Snapshot `2026-02-01` / `2026-02-02` | All estates (86 files); 3 Verna `.geojsonl` layers (estate, 542 plots, 163 roads) | **Yes** — `EPSG:4326` GeoJSONL | `HTTP/2 200` (`steps.sh` & 1.04 MB zip accessible) | **Useful reference snapshot**; note `steps.sh` uses legacy pre-consolidation layer names |
| **2006 RDA Goa Phase IV Drawing** (`rdagoa.com`) | Private architectural firm (RDA Goa) | Project completion **2006**; JPEG modified `2018-12-31` | **Phase IV only** (~33 lakh sq.m acquisition brief) | **No** — `980x900` JFIF JPEG | `HTTP/1.1 200` (HTML & JPEG live) | **Do not use as current map** (outdated, partial, third-party copyright) |
| **Community `gofile.io` Uploads** (`ZX9qZX`, `KGWV7T`) | Unverified community uploader (`Spunkyguy1`) | Claimed `25/07/2025` (DWG/PDF) & `2026-02-03` | Claimed full Verna layout | Claimed "geotagged" DWG — **unverified** | Web shell `HTTP/2 200`; public API returns `error-token` (not anonymously verifiable) | **Not suitable** (unverified provenance, ephemeral host, unclear rights) |
| **Goa-IDC Web Portals** (`idc.goa.gov.in`, `goaidc.com`) | Primary Government (Goa-IDC) | Live React/Leaflet SPA at `idc.goa.gov.in/goa-idc` | Statewide Goa-IDC estates | Backed by `idc.goa.gov.in/geoserver/` | `idc.goa.gov.in/` -> `302` -> `200`; `goaidc.com` fails TLS (`certificate has expired`) | Reference portal (`idc.goa.gov.in/goa-idc`) |
| **Goa TCP & Goa Gazette** (`tcp.goa.gov.in`, `goaprintingpress.gov.in`) | Statutory planning / official gazette authorities | Ongoing statutory notices | Goa regional/statutory planning | N/A (text/gazette notices; no Verna master plan map found) | `tcp.goa.gov.in/` returns `HTTP/2 200` | Needed only for formal RTI/statutory verification of notified open spaces |

---

## Authoritativeness & Licensing Assessment

### 1. Goa-IDC GeoServer (`https://idc.goa.gov.in/geoserver/`)
- **Authoritativeness:** High for operational estate boundaries, plot subdivisions, allotment status, roads, and utility infrastructure. Goa-IDC is the statutory corporation established under the Goa Industrial Development Act to plan, develop, and manage industrial estates in Goa.
- **Caveat on Statutory Status:** A GIS plot-allotment database is an **operational cadastre/layout dataset**, not necessarily identical to a formally gazetted Town & Country Planning (TCP) statutory Master Plan or Outline Development Plan (ODP). Any Amche Atlas layer derived from Goa-IDC GeoServer should be titled accurately (e.g., *"Verna Industrial Estate — Goa-IDC GIS Plot Layout"*) and never mislabeled as a gazetted TCP Master Plan.
- **Licensing:** Neither the WMS `GetCapabilities` nor the WFS `GetCapabilities` XML declares an explicit open license (such as CC-BY-4.0 or India's Government Open Data License, GODL). While the endpoints are publicly exposed without authentication, Amche Atlas maintainers should:
  1. Clearly attribute **Goa Industrial Development Corporation (Goa-IDC)** with the exact extraction date and WFS endpoint URL.
  2. Seek written confirmation (or file an RTI / open-data request) confirming reuse rights under GODL / public domain terms before publishing derived datasets widely.

### 2. 2006 RDA Goa Drawing (`rdagoa.com`)
- **Authoritativeness:** Low for current land-use analysis. It is a 20-year-old private architectural portfolio summary covering only Phase IV (33 lakh sq.m), and even mislabels the client acronym on its own webpage as `GOA INDUSTRIAL DEVELOPMENT CORPORATION (GSIDC)` (conflating Goa-IDC with GSIDC).
- **Licensing:** Third-party commercial website content protected by default copyright. Redistribution, hosting, or derivative digitization for Amche Atlas without written permission from RDA Goa is **not legally appropriate**.

### 3. Community `gofile.io` Uploads (`ZX9qZX`, `KGWV7T`)
- **Authoritativeness:** Unverifiable. The uploader claimed the first archive was dated `25/07/2025` and the second combined a geotagged DWG with `ramSeraph`'s GeoServer extract, but neither file's chain of custody, issuing office, or official approval stamp can be verified.
- **Licensing & Stability:** Unknown copyright/confidentiality status (internal CAD drawings may not be cleared for public redistribution) and hosted on an ephemeral file-sharing service (`gofile.io`) whose public API rejects unauthenticated content queries (`{"status":"error-token","data":{}}`).

---

## Georeferencing & Amche Atlas Integration Path

### Why Georeferencing the 2006 Map Is Unnecessary (and Risky)
The original issue author (`anirudhkishore96`) asked whether to georeference the 2006 RDA Goa map to analyze designated open spaces and identify greening interventions. **We recommend against georeferencing the 2006 JPEG** because:
1. It is an un-georeferenced `980x900` raster of **Phase IV only** from 2006.
2. Authoritative, georeferenced **vector polygons for all phases (Phases I–IV)** — explicitly tagging `Open Space` / `Open space` parcels — are already live on Goa-IDC's GeoServer.
3. Overlaying a 2006 concept drawing onto current satellite imagery risks misrepresenting superseded layouts as current statutory open spaces.

### Technical Integration Path for Amche Atlas
Live HTTP inspection on `2026-12-07` revealed two critical technical details that shape how Amche Atlas should integrate this data:

1. **No CORS Headers on Goa-IDC GeoServer:**  
   Both `WMS` and `WFS` responses from `https://idc.goa.gov.in/geoserver/` omit `Access-Control-Allow-Origin` and include `X-Frame-Options: SAMEORIGIN` / restrictive CSP headers. Because Amche Atlas runs in the browser (MapLibre GL JS), direct client-side `fetch()` or WebGL tile loading from `idc.goa.gov.in/geoserver/` will fail CORS checks.
2. **Unified Statewide WFS 2.0.0 Schema (Post-Feb 2026 Refactor):**  
   Goa-IDC consolidated its earlier per-estate layers (`goa-idc:PLOT_BOUNDARY_VERNA`, etc.) into statewide layers (`goa-idc:estates`, `goa-idc:plots`, `goa-idc:roads`, etc.) natively stored in **`EPSG:32643`**. WFS 2.0.0 supports direct filtering (`cql_filter=industrial_estate='Verna'`) and server-side reprojection to **`EPSG:4326`** (`srsName=EPSG:4326`).

#### Recommended Pipeline
1. **Extract a clean, reproducible snapshot via WFS 2.0.0** (reprojected to `EPSG:4326` GeoJSON):
   - Estate boundary: `goa-idc:estates` filtered by `name='Verna'`
   - Plot polygons (including Open Spaces): `goa-idc:plots` filtered by `industrial_estate='Verna'`
   - Roads / utilities (optional): spatial `BBOX` filter on `goa-idc:roads`, `goa-idc:water_pipelines`, `goa-idc:drainage_lines` using Verna's bounding box.
2. **Normalize known attribute inconsistencies before publishing:**
   - **Case inconsistency in `idc_category`:** Live Verna plots contain both `"Open Space"` (15 features) and `"Open space"` (3 features) — **18 features total (`1,678,767.47 sq.m` physical area)** — plus `4` features with `null` category. Normalize case (e.g., `"Open Space"`) during ETL while preserving the raw field for auditability.
   - **Inconsistent `phase` naming:** 20 distinct strings exist for Phases I–IV (e.g., `"Phase I"` vs `"Phase-I"`, `"Phase IV"` vs `"Phase-IV"`, `"Phase II B"` vs `"Phase-IIB"`, plus `"NA"` for 35 features). Normalize into a clean display attribute if used for filtering.
3. **Host as a versioned static asset (GeoJSON or PMTiles):**  
   Host the processed `EPSG:4326` layer in a versioned public data repo (following Amche Atlas's existing pattern for `geojson` / `vector` layers in `config/goa.atlas.json`) with CORS enabled, avoiding runtime dependency on `idc.goa.gov.in` uptime or CORS policy.
4. **Clear UI Labeling & Provenance Metadata:**  
   - **Layer title:** `Verna Industrial Estate — Plots & Open Spaces (Goa-IDC GIS)`
   - **Attribution:** `Source: Goa Industrial Development Corporation (idc.goa.gov.in/geoserver), WFS snapshot YYYY-MM-DD.`
   - **Style suggestion:** Highlight `Open Space` polygons distinctly (e.g., green fill/outline) so users can directly compare designated open spaces against current satellite imagery in Amche Atlas to identify greening opportunities or encroachments.

---

## Open Gaps & Recommended Next Steps

1. **No Publicly Downloadable Statutory Master Plan PDF:**  
   Neither `idc.goa.gov.in` nor `tcp.goa.gov.in` exposes a downloadable, signed/gazetted Verna Industrial Estate Master Plan PDF (Phases I–IV + newer IT/ITES park revisions). If statutory verification of reserved open spaces is needed for legal or advocacy work, file an RTI application with **Goa-IDC** (and copy **Goa TCP**) requesting the latest approved layout/master plan drawing (PDF + CAD/GIS) and approval date.
2. **Schema Discrepancy on Open Spaces (`IDC_Category` vs `IILB_Plot_Type`):**  
   In the Feb 2026 `goa_idc.zip` snapshot, `18` Verna features had `IDC_Category` = `Open Space`/`Open space`, whereas only `12` had `IILB_Plot_Type` = `Open Green Buffer land` (and `20` had `null`). The refactored live `goa-idc:plots` WFS layer retains `idc_category` (still `18` open space features) and drops the `IILB_*` columns. Ground-truthing those 18 polygons against high-resolution satellite imagery (and checking the 4 `null`-category features) is recommended before planning on-ground greening interventions.
3. **Update `ramSeraph/staging_opendata` Extraction Notes:**  
   Because Goa-IDC retired per-estate layer names (`PLOT_BOUNDARY_VERNA`, `INDUSTRIAL_ESTATE_VERNA`, `ROAD_VERNA`) in favor of unified statewide layers (`goa-idc:plots`, `goa-idc:estates`, `goa-idc:roads`), the February 2026 `steps.sh` script will no longer match Verna layers by name and should be updated to query the unified WFS layers directly if re-run.
4. **Formal License Clarification:**  
   Confirm open-data reuse terms with Goa-IDC before adding a hosted snapshot to `config/goa.atlas.json`.

---

*See [sources-and-verification.md](./sources-and-verification.md) for the complete HTTP verification log, GeoServer layer inventory, WFS schema inspection, and exact feature counts observed on `2026-12-07`.*
