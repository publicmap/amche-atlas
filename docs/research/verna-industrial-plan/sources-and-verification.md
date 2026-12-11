# Sources and Live Verification Log — Verna Industrial Master Plan

**Verification Date:** `2026-12-07` (UTC)  
**Issue Reference:** `publicmap/amche-atlas#147`  
**Method:** Live HTTP/TLS inspection (`curl -sI` / `curl -sL`), OGC WMS/WFS `GetCapabilities` & `DescribeFeatureType` queries, inspection of `ramSeraph/staging_opendata` script and `goa_idc.zip` archive, and web searches for official Goa-IDC / Goa TCP / Goa Gazette publications.

---

## 1. HTTP & Endpoint Verification Summary (`2026-12-07`)

| # | Source / URL | Observed HTTP / TLS Result | Key Headers / Metadata | Notes |
| :- | :--- | :--- | :--- | :--- |
| 1 | `https://www.rdagoa.com/verna-industrial-phase-4-architect-goa.html` | `HTTP/1.1 200 OK` | `Server: Apache/2.4.52`, `Content-Type: text/html; charset=ISO-8859-1` | Live portfolio page for *"MASTERPLAN OF VERNA INDUSTRIAL ESTATE PHASE IV"* (Year of Completion: `2006`). |
| 2 | `https://www.rdagoa.com/uploads/project_pics/314_projpics_42-Planning-and-Design-of-Verna-Industrial-Esta.jpg` | `HTTP/1.1 200 OK` | `Content-Type: image/jpeg`, `Content-Length: 483838`, `Last-Modified: Mon, 31 Dec 2018 11:18:44 GMT` | `980x900` JFIF 1.01 baseline JPEG (`gd-jpeg v1.0`). No geospatial metadata. |
| 3 | `https://goaidc.com` / `https://www.goaidc.com` | **TLS Error (`curl: (60)`)** | Connects to `103.27.233.202:443`; `SSL certificate problem: certificate has expired` | Legacy/alternate domain unreachable over valid HTTPS as of `2026-12-07`. |
| 4 | `https://idc.goa.gov.in/` | `HTTP/2 302` -> `https://idc.goa.gov.in/goa-idc` -> `HTTP/2 200` | `Content-Type: text/html; charset=utf-8`, `Content-Length: 1740` | Official Goa-IDC React/Leaflet GIS web portal (`<title>Goa-IDC</title>`). |
| 5 | `https://idc.goa.gov.in/geoserver/` | `HTTP/2 302` -> `/geoserver/index.html` -> `HTTP/2 200` | `Server: Jetty(10.0.25)`, `Last-Modified: Fri, 19 Sep 2025 07:43:40 GMT` | Live GeoServer instance serving WMS 1.3.0 & WFS 2.0.0. |
| 6 | `https://idc.goa.gov.in/geoserver/wms?service=WMS&version=1.3.0&request=GetCapabilities` | `HTTP/2 200` | `Content-Type: text/xml`, ~306 KB XML, **no `Access-Control-Allow-Origin` header** | Lists 44 total layers (16 in `goa-idc:` workspace; remainder are default GeoServer demo layers). |
| 7 | `https://idc.goa.gov.in/geoserver/wfs?service=WFS&version=2.0.0&request=GetCapabilities` | `HTTP/2 200` | `Content-Type: application/xml`, `Content-Length: 112752`, **no `Access-Control-Allow-Origin` header** | Live WFS 2.0.0 supporting `application/json`, `cql_filter`, and `srsName=EPSG:4326`. |
| 8 | `https://github.com/ramSeraph/staging_opendata/blob/main/maps/goa_idc/steps.sh` | `HTTP/2 200` | Raw script (`1004` bytes) accessible via `raw.githubusercontent.com` | Uses `uvx --from wmsdump wms-extractor` against `https://idc.goa.gov.in/geoserver`. |
| 9 | `https://github.com/user-attachments/files/24995696/goa_idc.zip` | `HTTP/2 302` -> `HTTP/2 200` | `Content-Type: application/zip`, `Content-Length: 1036156`, `Last-Modified: Sun, 01 Feb 2026 20:22:24 GMT` | Archive containing 86 files (extracted Feb 2026), including 3 Verna `.geojsonl` layers. |
| 10 | `https://tcp.goa.gov.in/` | `HTTP/2 200` | `Server: Apache`, `<title>Town & Country Planning Department – TCP</title>` | Official Goa TCP portal; no standalone Verna Industrial Master Plan map download found. |
| 11 | `https://gofile.io/d/ZX9qZX` | `HTTP/2 200` (SPA shell, `3407` bytes); API `error-token` | `Server: nginx`; `https://api.gofile.io/contents/ZX9qZX` -> `{"status":"error-token","data":{}}` | Shared by `Spunkyguy1` (`2025-10-25`). Ephemeral host; cannot be anonymously verified via HTTP/API. |
| 12 | `https://gofile.io/d/KGWV7T` | `HTTP/2 200` (SPA shell, `3407` bytes); API `error-token` | `Server: nginx`; `https://api.gofile.io/contents/KGWV7T` -> `{"status":"error-token","data":{}}` | Shared by `Spunkyguy1` (`2026-02-03`). Ephemeral host; cannot be anonymously verified via HTTP/API. |

---

## 2. Goa-IDC GeoServer Technical Audit (`https://idc.goa.gov.in/geoserver/`)

### 2.1 Architecture Change Between Feb 2026 and Dec 2026
- **Jan–Feb 2026 (documented by `alansaviolobo` & `ramSeraph` in issue #147):**  
  Each industrial estate was published as separate layers (e.g., `goa-idc:INDUSTRIAL_ESTATE_VERNA`, `goa-idc:PLOT_BOUNDARY_VERNA`, `goa-idc:ROAD_VERNA`), alongside estate-specific and statewide utility layers.
- **Live State on `2026-12-07`:**  
  Goa-IDC consolidated the `goa-idc` workspace into **16 unified statewide layers**. Queries for legacy per-estate layer names no longer appear in `WMS GetCapabilities`.

### 2.2 Live `goa-idc:*` Layer Inventory (`2026-12-07`)

| Layer Name | Native CRS | Geographic Bounding Box `[W, S, E, N]` |
| :--- | :--- | :--- |
| `goa-idc:estates` | `EPSG:32643`, `CRS:84` | `[73.7912, 15.0071, 74.1654, 15.6904]` |
| `goa-idc:plots` | `EPSG:32643`, `CRS:84` | `[73.7912, 15.0071, 74.1654, 15.6904]` |
| `goa-idc:plots_main` | `EPSG:32643`, `CRS:84` | `[73.7912, 15.0071, 74.1654, 15.6904]` |
| `goa-idc:plots_number` | `EPSG:32643`, `CRS:84` | `[73.7916, 15.0074, 74.1652, 15.6897]` |
| `goa-idc:roads` | `EPSG:32643`, `CRS:84` | `[73.7913, 15.0073, 74.1636, 15.6902]` |
| `goa-idc:drainage_lines` | `EPSG:32643`, `CRS:84` | `[73.7915, 15.0073, 74.1645, 15.6897]` |
| `goa-idc:electrical_lines` | `EPSG:32643`, `CRS:84` | `[73.7917, 15.0075, 74.0832, 15.6894]` |
| `goa-idc:fire_hydrants` | `EPSG:32643`, `CRS:84` | `[73.7926, 15.1799, 74.1637, 15.6885]` |
| `goa-idc:gas_pipelines` | `EPSG:32643`, `CRS:84` | `[73.8252, 15.4125, 73.9823, 15.6410]` |
| `goa-idc:oh_reservoirs` | `EPSG:32643`, `CRS:84` | `[73.7940, 15.0103, 74.1626, 15.6900]` |
| `goa-idc:ug_reservoirs` | `EPSG:32643`, `CRS:84` | `[73.7941, 15.0096, 74.1626, 15.6900]` |
| `goa-idc:water_pipelines` | `EPSG:32643`, `CRS:84` | `[73.7915, 15.0073, 74.1645, 15.6897]` |
| `goa-idc:streetlights` | `EPSG:32643`, `CRS:84` | `[73.7921, 15.0075, 74.1502, 15.6897]` |
| `goa-idc:national_highway` | `EPSG:32643`, `CRS:84` | `[73.8036, 14.9078, 74.2727, 15.7996]` |
| `goa-idc:railway_line` | `EPSG:32643`, `CRS:84` | `[73.7911, 14.9152, 74.3177, 15.7416]` |
| `goa-idc:states` | `EPSG:3857`, `CRS:84` | `[68.0935, 6.7544, 97.4115, 37.0775]` |

### 2.3 WFS 2.0.0 Schema & Live Verna Query Results (`2026-12-07`)
- **`goa-idc:estates`:** 23 industrial estates statewide; Verna is `id: 23`, `name: "Verna"`, `district_id: 2` (South Goa). Passing `srsName=EPSG:4326` returns valid WGS 84 `MultiPolygon` coordinates (e.g., `[73.92745551, 15.37759643]`).
- **`goa-idc:plots` schema (`DescribeFeatureType`):**  
  `id`, `geom` (`MultiSurface`), `unit_name`, `plot_number`, `total_number_of_plots`, `area_allotted`, `area_physical`, `area_difference`, `percentage`, `state`, `district`, `taluka`, `village`, `phase`, `industrial_estate`, `idc_category`, `idc_status`, `plot_id`, `estate_id`.
- **Live Verna query:**  
  `GET https://idc.goa.gov.in/geoserver/wfs?service=WFS&version=2.0.0&request=GetFeature&typeNames=goa-idc:plots&outputFormat=application/json&cql_filter=industrial_estate=%27Verna%27`
  - **Total features returned:** `542`
  - **`idc_category` breakdown:**
    - `Industrial`: `476`
    - `Commercial`: `26`
    - `Utilities`: `18`
    - `Open Space`: `15`
    - `Open space`: `3` *(case variation — combined Open Space count is **18**)*
    - `null`: `4`
  - **`idc_status` breakdown:** `Allotted` (`512`), `Reserved` (`16`), `Vacant` (`10`), `null` (`4`).
  - **Open Space total physical area (`area_physical`):** `1,678,767.47 sq.m` (~167.88 ha).
  - **`phase` values (20 distinct strings, reflecting inconsistent formatting):** `Phase-IV` (`125`), `Phase-IIIB` (`78`), `Phase-I` (`69`), `Phase-IIC` (`63`), `Phase-IIB` (`38`), `NA` (`35`), `Phase-IA` (`34`), `Phase III B` (`21`), `Phase II B` (`14`), `Phase-IIIA` (`14`), `Phase-IIA` (`11`), `Phase II C` (`9`), `Phase I` (`6`), `Phase IV` (`6`), `Phase III A` (`5`), `Phase I A` (`4`), `Phase-IID` (`4`), `Phase II A` (`3`), `Phase-IIE` (`2`), `Phase-III` (`1`).

### 2.4 CORS Check (`Origin: https://amche.in`)
- **WMS GetCapabilities:** Returned `HTTP/2 200`, `x-frame-options: SAMEORIGIN`, restrictive `content-security-policy`, and **no `Access-Control-Allow-Origin` header**.
- **WFS GetFeature (JSON):** Returned `HTTP/2 200`, `content-type: application/json;charset=utf-8`, and **no `Access-Control-Allow-Origin` header**.
- **Implication:** Client-side browser requests from Amche Atlas cannot query `idc.goa.gov.in/geoserver/` directly; server-side/CI extraction to a CORS-enabled static host is required.

---

## 3. `ramSeraph/staging_opendata` Script & `goa_idc.zip` Audit

- **Script URL:** `https://github.com/ramSeraph/staging_opendata/blob/main/maps/goa_idc/steps.sh` (only file in `maps/goa_idc/`).
- **Extraction Method:** Uses `uvx --from wmsdump wms-extractor` to discover layers (`explore`) and extract features by extent (`NDUSTRIAL_ESTATE`), `Unique_ID` (`plot_`), `EntityHand` (`ROAD_`), `gid` (`goa-idc:ROAD_PILERNE`), and remaining `goa-idc` utility layers.
- **Archive Contents (`goa_idc.zip`, `1,036,156` bytes, `86` files):**
  - `data/goa-idc_INDUSTRIAL_ESTATE_VERNA.geojsonl` — `4` `MultiPolygon` features (`EPSG:4326`), property `Layer: "VERNA IE"`.
  - `data/goa-idc_PLOT_BOUNDARY_VERNA.geojsonl` — `542` `MultiPolygon` features (`EPSG:4326`). Matches the live `2026-12-07` WFS counts (`476` Industrial, `26` Commercial, `18` Utilities, `15` `Open Space` + `3` `Open space`, `4` `null`; `1,678,767.47 sq.m` Open Space physical area). Also includes legacy `IILB_*` fields (`IILB_Plot_Type`: `467` Industrial Plot, `26` Commercial, `16` Utilities, `12` Open Green Buffer land, `1` Vacant, `20` `null`), which are not exposed on the refactored live `goa-idc:plots` WFS layer.
  - `data/goa-idc_ROAD_VERNA.geojsonl` — `163` `MultiLineString` features (`EPSG:4326`), properties `Layer`, `EntityHand`, `Text`.
- **Reproducibility Note:** Because Goa-IDC replaced the per-estate layer names with unified statewide layers (`goa-idc:estates`, `goa-idc:plots`, `goa-idc:roads`), running `steps.sh` verbatim today will no longer match Verna's legacy layer names. Direct WFS 2.0.0 queries against `goa-idc:plots` and `goa-idc:estates` are now simpler and cleaner.

---

## 4. 2006 RDA Goa Drawing Audit

- **Page URL:** `https://www.rdagoa.com/verna-industrial-phase-4-architect-goa.html`
- **Image URL:** `https://www.rdagoa.com/uploads/project_pics/314_projpics_42-Planning-and-Design-of-Verna-Industrial-Esta.jpg`
- **Observed Page Metadata:**
  - **Project Name:** `MASTERPLAN OF VERNA INDUSTRIAL ESTATE PHASE IV`
  - **Client (as listed on page):** `GOA INDUSTRIAL DEVELOPMENT CORPORATION (GSIDC)` *(acronym error on source page)*
  - **Year of Completion:** `2006`
  - **Cost of Project:** `10 CR`
  - **Brief:** *"Government of Goa to promote Industrial growth in the state acquired 33 lakhs square meters of Land in Verna Goa. The brief was to plan an Industrial estate with modern facilities, wide roads, truck terminus and utilities for workers, housing etc."*
- **Image Technical Details:** `483,838` bytes, `980x900` pixels, baseline JFIF 1.01 JPEG, `Last-Modified: Mon, 31 Dec 2018 11:18:44 GMT`. Contains no spatial reference, scale bar verification, or official approval seal.

---

## 5. Community `gofile.io` Links & Other Official Portals

- **`https://gofile.io/d/ZX9qZX`** (posted `2025-10-25`, claimed `25/07/2025` Verna layout PDF + DWG) and **`https://gofile.io/d/KGWV7T`** (posted `2026-02-03`, claimed geotagged DWG combined with `ramSeraph` data):
  - Both URLs return `HTTP/2 200` with an identical `3,407`-byte client-side HTML shell (Gofile's SPA wrapper, which returns `200` regardless of whether a folder is active or expired).
  - Unauthenticated queries to `https://api.gofile.io/contents/<id>` return `{"status":"error-token","data":{}}`.
  - Even if retrievable interactively, neither link carries verifiable government provenance, official publication metadata, or clear open-data licensing.
- **Goa TCP (`https://tcp.goa.gov.in/`) & Goa Gazette (`goaprintingpress.gov.in`):**
  - `https://tcp.goa.gov.in/` is live (`HTTP/2 200`). Web searches across `goa.gov.in`, `goaprintingpress.gov.in`, `tcp.goa.gov.in`, and `goavidhansabha.gov.in` confirm Goa-IDC e-auction plot notices, legislative plot inventories, IT/ITES park FAR revisions (e.g., "Hello World" IT/ITES Park FAR increase from 150 to 300), and utility/labor gazette notifications for Verna Industrial Estate, but **no publicly downloadable, consolidated statutory Master Plan map newer than 2006** was found.
