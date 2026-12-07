# Goa Urban Areas LULC Analysis (Issue #198)

Reproducible methodology, data-sourcing guide, and pure-Node.js analysis workflow for estimating Land Use / Land Cover (LULC) across **Goa's Census 2011 urban areas** — specifically the **70 urban units** recognized by the Census of India 2011 (**14 Statutory Towns** + **56 Census Towns**), scaled at the **census-village / census-town** level rather than Village Panchayats.

> **Important Note on Published Numbers & Synthetic Fixtures**
> No real Goa LULC estimates are committed or fabricated in this directory. The files under `fixtures/` (`synthetic-urban-wards.geojson` and `synthetic-lulc-grid.geojson`) are **explicitly synthetic** test fixtures (`"synthetic": true`) used solely by `js/tests/goa-lulc-analysis.test.js` to verify CRS validation, geometry repair, geodesic area calculation, overlap deduplication, and nodata accounting.

---

## 1. Geography: Census 2011 Urban Units vs. Village Panchayats

In the **Census of India 2011**, Goa (`state_code_2011 = 30`; North Goa `585`, South Goa `586`) recorded **70 urban units**:

- **14 Statutory Towns (ST):** Urban local bodies constituted under statute (Municipal Corporation of the City of Panaji, and Municipal Councils such as Margao, Mapusa, Mormugao, Ponda, Bicholim, Cuncolim, Curchorem-Cacora, Pernem, Quepem, Sanguem, Sanquelim, Valpoi, Canacona).
- **56 Census Towns (CT):** Census villages that met all three Census of India urban criteria in 2011 (population ≥ 5,000, population density ≥ 400 persons/km², and ≥ 75% of male main workers engaged in non-agricultural pursuits) despite remaining administratively governed by Village Panchayats.

### Why Village Panchayat Boundaries Must Not Be Substituted

Village Panchayats frequently **group multiple revenue/census villages** together (combining urban Census Towns with adjacent rural census villages), or split/realign jurisdictions differently from Census 2011 enumeration boundaries. Substituting Village Panchayat polygons for Census 2011 urban census-village / census-town polygons would bias urban LULC totals by including rural hinterland or misaligning with Census 2011 urban population and area denominators.

Accordingly, `scripts/lulc-goa/lulc-analyzer.mjs` enforces `validateUrbanBoundarySchema()`, which checks for Census 2011 urban schema fields (`census_2011_code` / `village_code_2011` / `town_code_2011`, `TRU = "Urban"`, `town_type`) and **rejects** datasets containing Village Panchayat attributes or `TRU = "Rural"` features.

---

## 2. Authoritative Open Data Sources & Access Status

### A. Census 2011 Goa Urban Boundaries (Census Villages / Towns)

| Source | Format & CRS | Access Status | Notes & Caveats |
| :--- | :--- | :--- | :--- |
| **DataMeet Indian Village Boundaries** (`datameet/indian_village_boundaries`, `ga/ga.geojson` + `ga/ga.csv`) | GeoJSON / CSV (`EPSG:4326`) | **Publicly downloadable** via GitHub (`raw.githubusercontent.com/datameet/indian_village_boundaries/master/ga/ga.geojson`) | Contains `village_code_2011`, `village_name_2011`, `state_code_2011` (`30`), `district_code_2011`, and `sub_district_code_2011`. **Blocker / Gap:** Does *not* include a `TRU` (Total/Rural/Urban) or `town_type` column; must be joined with the Census 2011 Primary Census Abstract (PCA) / Town Directory to isolate the 70 urban units (14 ST + 56 CT), and statutory town extents should be cross-checked against municipal wards. |
| **SHRUG v2** (Development Data Lab, `devdatalab.org/shrug`) | Shapefile / GeoPackage (`EPSG:4326`) + `shrug-pc11-town-keys` | **Portal download (gated by DDL terms/form)** | Harmonizes Census 2011 village & town polygons (`pc11_tv_id` / `shrid`) with Census 2011 Town Directory urban flags. Recommended for exact Census 2011 urban filtering once downloaded locally. |
| **Census of India 2011 PCA & Town Directory (Table A-4)** (`censusindia.gov.in`) | XLS / CSV | **Manual portal download** | Authoritative lookup table for the 70 Goa urban units (14 Statutory Towns + 56 Census Towns) and their official 6-digit Census 2011 codes. |

### B. Authoritative LULC Datasets

#### 1. ESA WorldCover 10m 2021 v200 (Primary Target Taxonomy)

- **Provider:** European Space Agency (ESA) WorldCover Consortium (VITO, Brockmann Consult, CS SI, Gamma Remote Sensing, IIASA, Wageningen University).
- **Date & Version:** 2021 annual composite, **v200** (released October 2022).
- **Spatial Resolution:** 10 meters (Sentinel-1 SAR + Sentinel-2 optical).
- **License:** **CC-BY-4.0**.
- **Required Attribution:**
  > © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium.
- **Public Access Status:** **Verified publicly downloadable (HTTP 200, no credentials required)** from AWS Open Data (`s3://esa-worldcover`, region `eu-central-1`). Goa (`lon 73.6–74.4`, `lat 14.8–15.9`) is fully covered by two 3° × 3° Cloud-Optimized GeoTIFF (COG) tiles:
  - South Goa (`12°N–15°N, 72°E–75°E`):
    `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N12E072_Map.tif` (~11.5 MB)
  - North & Central Goa (`15°N–18°N, 72°E–75°E`):
    `https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N15E072_Map.tif` (~77.8 MB)

| Code | ESA WorldCover Class | Hex Color |
| ---: | :--- | :--- |
| `10` | Tree cover | `#006400` |
| `20` | Shrubland | `#ffbb22` |
| `30` | Grassland | `#ffff4c` |
| `40` | Cropland | `#f096ff` |
| `50` | Built-up | `#fa0000` |
| `60` | Bare / sparse vegetation | `#b4b4b4` |
| `70` | Snow and ice | `#f0f0f0` |
| `80` | Permanent water bodies | `#0064c8` |
| `90` | Herbaceous wetland | `#0096a0` |
| `95` | Mangroves | `#00cf75` |
| `100` | Moss and lichen | `#fae6a0` |

#### 2. Dynamic World V1 (Optional Secondary / Temporal Comparison)

- **Provider:** Google & World Resources Institute (WRI), Sentinel-2 10m near-real-time LULC (`GOOGLE/DYNAMICWORLD/V1`).
- **License:** **CC-BY-4.0**.
- **Access Status:** **Requires a Google Earth Engine account / authenticated export** to generate a Goa annual mode/composite GeoTIFF for 2022–present. Useful for tracking post-2021 urban expansion alongside ESA WorldCover 2021 v200 (note that Dynamic World uses 9 classes and does not separate Mangroves from Flooded Vegetation/Trees).

---

## 3. Data-Access & Environment Blockers (Why Real Goa Numbers Are Not Pre-Committed)

1. **Census 2011 urban cross-walk requires external manual/gated inputs:** While DataMeet's `ga/ga.geojson` is publicly downloadable, isolating the exact 70 Census 2011 urban units (14 Statutory Towns + 56 Census Towns) requires joining against either the Census of India 2011 PCA/Town Directory or SHRUG v2 (`devdatalab.org/shrug`), which are external portal downloads.
2. **Raster-to-vector pre-processing requires GDAL:** ESA WorldCover 2021 v200 tiles (`N12E072` + `N15E072`, ~89 MB total) are 10m GeoTIFF rasters. Clipping, mosaicking, and polygonizing them into `EPSG:4326` GeoJSON requires GDAL (`gdalbuildvrt`, `gdalwarp`, `gdal_polygonize.py`), which is intentionally kept outside this repository's zero-extra-dependency Node.js toolchain.

---

## 4. Reproducible Workflow on Real Downloaded Inputs

### Step 1: Download ESA WorldCover 2021 v200 Tiles for Goa

```bash
mkdir -p /tmp/goa-lulc-work && cd /tmp/goa-lulc-work

curl -LO https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N12E072_Map.tif
curl -LO https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N15E072_Map.tif
```

### Step 2: Mosaic, Clip to Goa Bounds, and Polygonize (GDAL)

```bash
gdalbuildvrt goa_worldcover_2021.vrt \
  ESA_WorldCover_10m_2021_v200_N12E072_Map.tif \
  ESA_WorldCover_10m_2021_v200_N15E072_Map.tif

# Clip to Goa WGS84 bounding box (73.6–74.4E, 14.8–15.9N)
gdalwarp -t_srs EPSG:4326 -te 73.6 14.8 74.4 15.9 -r near \
  goa_worldcover_2021.vrt goa_worldcover_2021_clip.tif

# Convert clipped raster to GeoJSON polygons with property "lulc_class"
gdal_polygonize.py -f GeoJSON goa_worldcover_2021_clip.tif \
  goa_worldcover_2021.geojson lulc lulc_class
```

### Step 3: Prepare Census 2011 Goa Urban Boundaries (`EPSG:4326`)

Obtain Census 2011 Goa village/town polygons (from SHRUG v2 or DataMeet `ga/ga.geojson` joined with Census 2011 PCA Table A-4), filter to the 70 urban units (`TRU = "Urban"`), and ensure each feature has:

- `census_2011_code` (or `village_code_2011` / `town_code_2011`)
- `name` (town / census-village name)
- `TRU`: `"Urban"`
- `town_type`: `"Statutory Town"` or `"Census Town"`
- `district`: `"North Goa"` or `"South Goa"`

Save as `goa_census_2011_urban.geojson` in `EPSG:4326`.

### Step 4: Run the Node.js LULC Analyzer CLI

```bash
node scripts/lulc-goa/run-analysis.mjs \
  --boundaries /tmp/goa-lulc-work/goa_census_2011_urban.geojson \
  --lulc /tmp/goa-lulc-work/goa_worldcover_2021.geojson \
  --output-dir /tmp/goa-lulc-work/output
```

This generates:
- `output/summary.json` — full per-unit and Goa-wide deduplicated LULC breakdown, CRS/validation diagnostics, overlap report, nodata accounting, attribution, and warnings.
- `output/summary.csv` — tabular summary with one row per urban unit plus a deduplicated `GOA_URBAN_TOTAL` row.

### Quick Verification with Synthetic Test Fixtures

```bash
node scripts/lulc-goa/run-analysis.mjs \
  --boundaries data/lulc-goa/fixtures/synthetic-urban-wards.geojson \
  --lulc data/lulc-goa/fixtures/synthetic-lulc-grid.geojson \
  --output-dir /tmp/goa-lulc-synthetic-out
```

---

## 5. Methodology, Accuracy & Limitations

- **Equal-Area Calculation:** Areas are computed in square kilometers using the Chamberlain-Duquette geodesic ring-area formula evaluated on the **WGS84 authalic ellipsoid** (`R_q = 6,371,007.18 m`), subtracting interior holes. At Goa's latitude (~15.4°N), this agrees with projected UTM Zone 43N (`EPSG:32643`) to within **< 0.1%**.
- **CRS & Bounds Enforcement:** Inputs must be WGS84 (`EPSG:4326`) lon/lat within Goa bounds (`lon 73.6–74.4`, `lat 14.8–15.9`). Projected coordinates (e.g., UTM meters) are rejected cleanly.
- **Geometry Validation & Repair:** Supports `Polygon` and `MultiPolygon`, auto-closes unclosed rings (logging repairs), and skips degenerate rings (< 4 positions after closure, non-finite coordinates, or zero area).
- **Overlap Accounting:** Pairwise overlaps between urban boundary polygons are detected, reported per-unit and globally, and **deduplicated** from Goa-wide LULC totals so overlapping slivers are not double-counted.
- **NoData Accounting:** Explicit nodata (`0`, `null`, unknown class codes) and uncovered urban area are tracked separately from classified area. Class percentages (`pct_of_classified`) sum to **100%** of classified area.
- **ESA WorldCover 2021 v200 Caveats for Goa:**
  - Global overall accuracy is ~76.7%, with higher accuracy for Tree cover, Built-up, and Water, and lower accuracy for Herbaceous wetland / Shrubland / Cropland boundaries.
  - In Goa's coastal and peri-urban settlements, dense coconut/areca-nut canopy over low-rise housing can cause **Built-up (`50`)** to be partially classified as **Tree cover (`10`)**.
  - Intertidal khazan lands and seasonal paddy fields may shift between **Cropland (`40`)**, **Herbaceous wetland (`90`)**, and **Permanent water bodies (`80`)** depending on monsoon/tide timing.
