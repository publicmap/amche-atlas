# Gazette of India Discovery & Indexing Prototype

> **Scope — Milestone 1: Discovery & Indexing**
>
> This tool is a zero-dependency Node.js ES module prototype for **Milestone 1** of [Issue #230](https://github.com/publicmap/amche-atlas/issues/230) (Notified maps and locations from Gazettes of India). It focuses strictly on discovering mappable Gazette notifications on the Internet Archive (`collection:gazetteofindia`), normalizing metadata into a validated JSON schema, extracting geographic reference hints, and generating ready-to-open IIIF & Allmaps Editor links. It does **not** yet perform PDF map-page extraction, automated coordinate table parsing, or atlas layer generation — those belong to subsequent milestones listed below.

## Architecture

```text
tools/gazette-indexer/
├── archive-client.mjs   # Archive.org Advanced Search, Metadata, & IIIF client with rate limiting & retries
├── indexer.mjs          # Series parsing, geographic reference extraction, Allmaps/IIIF links, & batch indexer
├── cli.mjs              # Runnable CLI supporting live Archive.org queries and offline fixture runs
├── schema.json          # JSON Schema (draft-07) for normalized Gazette records
├── fixtures/            # Realistic offline Archive.org search, metadata, and IIIF manifest fixtures
└── README.md            # This documentation
```

### Key Capabilities

1. **Archive.org API Client (`archive-client.mjs`)**:
   - Targets `collection:gazetteofindia` via `https://archive.org/advancedsearch.php`, `https://archive.org/metadata/{identifier}`, and `https://iiif.archive.org/iiif/{identifier}/manifest.json`.
   - Includes a default high-signal mappable keyword preset (`MAP OF ECO-SENSITIVE ZONE`, `BOUNDARY DESCRIPTION`, `latitudes and longitudes`, `boundary details`, `List of geo-coordinates`, `LATITUDE AND LONGITUDE OF PROMINENT LOCATIONS`, `GEO-COORDINATES OF PROMINENT LOCATIONS`).
   - Built-in minimum-interval rate limiter (`createRateLimiter`) and exponential-backoff retry logic (`fetchWithRetry`) for HTTP `429` / `5xx` and transient network errors, while failing fast on non-retryable `4xx` responses (e.g., `404`).
2. **Normalization & Geographic Signal Extraction (`indexer.mjs`)**:
   - Parses Central Extraordinary (`in.gazette.central.e.*`), Central Weekly (`in.gazette.central.w.*`), and State Gazette (`in.goa.egaz.*`, `in.gazette.<state>.*`) identifiers.
   - Extracts thematic categories (`eco_sensitive_zone`, `wildlife_sanctuary`, `national_park`, `land_acquisition`, `public_infrastructure`), matched high-signal keywords, DMS & decimal coordinate mentions, Indian state/UT mentions, and cadastral survey/plot/khasra numbers.
   - Generates canonical Archive.org URLs, IIIF manifest URLs, and pre-configured Allmaps Editor links using the Indian Open Maps Survey of India / OSM background:
     ```text
     https://editor.allmaps.org/images?url=https://iiif.archive.org/iiif/{identifier}/manifest.json&bg-preset=osm&bg-url=https://indianopenmaps.fly.dev/soi/osm/{z}/{x}/{y}.webp
     ```
3. **Schema Validation (`schema.json`)**:
   - Draft-07 JSON Schema defining every required field (`identifier`, `title`, `publication_date`, `gazette_series`, `source_url`, `iiif_manifest_url`, `allmaps_editor_url`, `format`, `geographic_references`, `extraction_status`, `indexed_at`).

## CLI Usage

No extra npm dependencies are required (Node.js 18+ built-ins only).

### Offline Mode (against bundled fixtures)

```bash
node tools/gazette-indexer/cli.mjs \
  --offline-fixture tools/gazette-indexer/fixtures
```

Write the output to a file:

```bash
node tools/gazette-indexer/cli.mjs \
  --offline-fixture tools/gazette-indexer/fixtures \
  --out /tmp/gazette-index.json
```

### Live Mode (against Archive.org)

```bash
# Default high-signal mappable keyword search
node tools/gazette-indexer/cli.mjs --rows 10 --out gazette-index.json

# Custom Lucene query within collection:gazetteofindia
node tools/gazette-indexer/cli.mjs \
  --query '"MAP OF ECO-SENSITIVE ZONE" AND Goa' \
  --rows 5

# Fast discovery-only scan (skip per-item metadata and IIIF checks)
node tools/gazette-indexer/cli.mjs \
  --query '"BOUNDARY DESCRIPTION"' \
  --rows 25 \
  --skip-metadata \
  --skip-iiif
```

## Data & Attribution

- **Primary Source**: Official Gazette of India (Central and State Gazettes), published by the Government of India / respective State Governments (Department of Publication / State Printing & Stationery departments).
- **Archive & Hosting**: Digitized and mirrored on the Internet Archive under [`collection:gazetteofindia`](https://archive.org/details/gazetteofindia) (maintained with community efforts including OpenCity / DataMeet / Indian Open Maps contributors).
- **Georeferencing Background**: Allmaps Editor links reference the Survey of India / OpenStreetMap background tile service at `indianopenmaps.fly.dev`.

## Roadmap (Future Milestones)

This prototype covers **Milestone 1 (Discovery & Indexing)**. Planned follow-up milestones:

- **Milestone 2 — PDF Map Page Detection**: Inspect DjVuTXT / OCR text and PDF embedded images to flag exact page numbers containing maps, plans, or coordinate annexures.
- **Milestone 3 — Coordinate Table Extraction**: Parse structured latitude/longitude tables (DMS & decimal) from Gazette text/PDFs into GeoJSON points/polygons with validation checks.
- **Milestone 4 — Georeferencing Queue (Allmaps & MapWarper)**: Publish a community tasking queue linking `ready_for_georeferencing` IIIF manifests to Allmaps annotations (and Amche Warper `/warper/` for standalone raster plates).
- **Milestone 5 — OSM Digitization & Amche Atlas Integration**: Convert verified georeferenced notifications and boundaries into OpenStreetMap features / PMTiles and generate curated Amche Atlas collection configs (`config/*.atlas.json`).
