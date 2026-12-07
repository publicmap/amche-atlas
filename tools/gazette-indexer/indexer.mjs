/**
 * Gazette of India discovery, normalization, and geographic reference extraction.
 *
 * Milestone 1 prototype: discovers Archive.org Gazette items, classifies series,
 * extracts mappable geographic hints, and prepares IIIF / Allmaps georeferencing links.
 */

import {
  ARCHIVE_IIIF_ENDPOINT,
  DEFAULT_COLLECTION,
  HIGH_SIGNAL_KEYWORDS,
  createArchiveClient,
} from './archive-client.mjs';

export const ALLMAPS_EDITOR_BASE = 'https://editor.allmaps.org/images';
export const ALLMAPS_BG_URL = 'https://indianopenmaps.fly.dev/soi/osm/{z}/{x}/{y}.webp';

const STATE_SLUG_MAP = {
  andhra: 'Andhra Pradesh',
  andhrapradesh: 'Andhra Pradesh',
  ap: 'Andhra Pradesh',
  arunachal: 'Arunachal Pradesh',
  arunachalpradesh: 'Arunachal Pradesh',
  as: 'Assam',
  assam: 'Assam',
  bh: 'Bihar',
  bihar: 'Bihar',
  br: 'Bihar',
  cg: 'Chhattisgarh',
  chhattisgarh: 'Chhattisgarh',
  dl: 'Delhi',
  delhi: 'Delhi',
  ga: 'Goa',
  goa: 'Goa',
  gj: 'Gujarat',
  gujarat: 'Gujarat',
  hr: 'Haryana',
  haryana: 'Haryana',
  hp: 'Himachal Pradesh',
  himachal: 'Himachal Pradesh',
  himachalpradesh: 'Himachal Pradesh',
  jh: 'Jharkhand',
  jharkhand: 'Jharkhand',
  jk: 'Jammu and Kashmir',
  ka: 'Karnataka',
  karnataka: 'Karnataka',
  kl: 'Kerala',
  kerala: 'Kerala',
  mh: 'Maharashtra',
  maharashtra: 'Maharashtra',
  mp: 'Madhya Pradesh',
  madhyapradesh: 'Madhya Pradesh',
  mn: 'Manipur',
  manipur: 'Manipur',
  ml: 'Meghalaya',
  meghalaya: 'Meghalaya',
  mz: 'Mizoram',
  mizoram: 'Mizoram',
  nl: 'Nagaland',
  nagaland: 'Nagaland',
  od: 'Odisha',
  odisha: 'Odisha',
  or: 'Odisha',
  orissa: 'Odisha',
  pb: 'Punjab',
  punjab: 'Punjab',
  py: 'Puducherry',
  puducherry: 'Puducherry',
  rj: 'Rajasthan',
  rajasthan: 'Rajasthan',
  sk: 'Sikkim',
  sikkim: 'Sikkim',
  tn: 'Tamil Nadu',
  tamilnadu: 'Tamil Nadu',
  ts: 'Telangana',
  tg: 'Telangana',
  telangana: 'Telangana',
  tr: 'Tripura',
  tripura: 'Tripura',
  uk: 'Uttarakhand',
  uttarakhand: 'Uttarakhand',
  up: 'Uttar Pradesh',
  uttarpradesh: 'Uttar Pradesh',
  wb: 'West Bengal',
  westbengal: 'West Bengal',
};

const INDIAN_STATES_AND_UTS = [
  'Andaman and Nicobar Islands',
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chandigarh',
  'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jammu and Kashmir',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Ladakh',
  'Lakshadweep',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Puducherry',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
];

const CATEGORY_PATTERNS = [
  {
    category: 'eco_sensitive_zone',
    pattern: /\beco[- ]?sensitive\s+zones?\b|\besz\b/i,
  },
  {
    category: 'wildlife_sanctuary',
    pattern: /\bwildlife\s+sanctuar(?:y|ies)\b|\bwls\b/i,
  },
  {
    category: 'national_park',
    pattern: /\bnational\s+parks?\b/i,
  },
  {
    category: 'land_acquisition',
    pattern:
      /\bland\s+acquisition\b|\bacquisition\s+of\s+land\b|\bsection\s+3[a-d]\b|\bright\s+to\s+fair\s+compensation\b/i,
  },
  {
    category: 'public_infrastructure',
    pattern:
      /\bnational\s+highway\b|\bnh[-\s]?\d+\b|\brailway\s+line\b|\bmetro\s+rail\b|\bairport\b|\bpipeline\b|\btransmission\s+line\b|\bport\s+limits\b|\bbypass\s+road\b/i,
  },
];

function uniqueStrings(items) {
  return [...new Set(items.map((item) => item.trim()).filter(Boolean))];
}

function toStringArray(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((v) => String(v).trim()).filter(Boolean);
  }
  return [String(value).trim()].filter(Boolean);
}

/**
 * Parse the Gazette series from an Internet Archive identifier (or fallback raw series).
 *
 * Examples:
 * - `in.gazette.central.e.2019-08-05.210456` -> `Central Extraordinary`
 * - `in.gazette.central.w.2018-04-07.12345`  -> `Central Weekly`
 * - `in.goa.egaz.2526-48.SI`                 -> `Goa State Gazette`
 */
export function parseGazetteSeries(identifier = '', rawSeries = '') {
  const id = String(identifier || '').trim().toLowerCase();

  if (id) {
    // Central Gazette patterns: in.gazette.central.e.* / in.gazette.central.w.*
    const centralMatch = id.match(/^in\.gazette\.central\.([a-z]+)\./);
    if (centralMatch) {
      const code = centralMatch[1];
      if (code === 'e' || code === 'extraordinary') return 'Central Extraordinary';
      if (code === 'w' || code === 'weekly') return 'Central Weekly';
      return 'Central Gazette';
    }
    if (id.startsWith('in.gazette.central')) {
      return 'Central Gazette';
    }

    // State e-Gazette pattern: in.<state>.egaz.*
    const stateEgazMatch = id.match(/^in\.([a-z]+)\.egaz(?:\.|$)/);
    if (stateEgazMatch) {
      const stateName = STATE_SLUG_MAP[stateEgazMatch[1]];
      if (stateName) return `${stateName} State Gazette`;
      const titled = stateEgazMatch[1].charAt(0).toUpperCase() + stateEgazMatch[1].slice(1);
      return `${titled} State Gazette`;
    }

    // State gazette pattern: in.gazette.<state>.*
    const stateGazetteMatch = id.match(/^in\.gazette\.([a-z]+)(?:\.|$)/);
    if (stateGazetteMatch && stateGazetteMatch[1] !== 'central') {
      const stateName = STATE_SLUG_MAP[stateGazetteMatch[1]];
      if (stateName) return `${stateName} State Gazette`;
      const titled =
        stateGazetteMatch[1].charAt(0).toUpperCase() + stateGazetteMatch[1].slice(1);
      return `${titled} State Gazette`;
    }
  }

  const fallback = String(rawSeries || '').trim();
  return fallback || 'Unknown';
}

/**
 * Extract mappable geographic references from Gazette text/metadata:
 * categories, high-signal keywords, DMS/decimal coordinates, states, and survey numbers.
 */
export function extractGeographicReferences(input = '') {
  const text = Array.isArray(input) ? input.filter(Boolean).join(' ') : String(input || '');

  const categories = [];
  for (const { category, pattern } of CATEGORY_PATTERNS) {
    if (pattern.test(text)) {
      categories.push(category);
    }
  }

  const lowerText = text.toLowerCase();
  const matchedKeywords = HIGH_SIGNAL_KEYWORDS.filter((kw) =>
    lowerText.includes(kw.toLowerCase())
  );

  // Extract DMS coordinates like 15° 29' 32" N or 73°49'40.5"E
  const dmsRegex =
    /\b\d{1,3}\s*°\s*\d{1,2}\s*['′’]\s*(?:\d{1,2}(?:\.\d+)?\s*(?:"|″|”|'')\s*)?[NSEW]\b/gi;
  const dmsMatches = text.match(dmsRegex) || [];

  // Extract decimal degree pairs in India's geographic bounds (lat 6..38, lon 68..98)
  const decimalPairRegex =
    /\b([6-9]\.\d{2,6}|[12]\d\.\d{2,6}|3[0-8]\.\d{2,6})\s*°?\s*[NS]?\s*[,;/]\s*(6[89]\.\d{2,6}|[78]\d\.\d{2,6}|9[0-8]\.\d{2,6})\s*°?\s*[EW]?\b/gi;
  const decimalMatches = text.match(decimalPairRegex) || [];

  const coordinates = uniqueStrings([...dmsMatches, ...decimalMatches]);

  // Detect Indian states / union territories
  const states = [];
  for (const state of INDIAN_STATES_AND_UTS) {
    const escaped = state.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const stateRegex = new RegExp(`\\b${escaped}\\b`, 'i');
    if (stateRegex.test(text)) {
      states.push(state);
    }
  }

  // Detect cadastral survey / plot / khasra / chalta numbers
  const surveyRegex =
    /\b(?:Survey|Sy\.?|S\.|Khasra|Plot|Chalta)\s*No\.?\s*\d+(?:[/-][A-Za-z0-9]+)*/gi;
  const surveyNumbers = uniqueStrings(text.match(surveyRegex) || []);

  const hasMappableContent =
    categories.length > 0 ||
    matchedKeywords.length > 0 ||
    coordinates.length > 0 ||
    surveyNumbers.length > 0;

  return {
    categories: uniqueStrings(categories),
    matched_keywords: uniqueStrings(matchedKeywords),
    coordinates,
    states: uniqueStrings(states),
    survey_numbers: surveyNumbers,
    has_mappable_content: hasMappableContent,
  };
}

/**
 * Build canonical Internet Archive details page URL.
 */
export function buildSourceUrl(identifier) {
  return `https://archive.org/details/${encodeURIComponent(identifier)}`;
}

/**
 * Build Internet Archive IIIF Presentation manifest URL.
 */
export function buildIiifManifestUrl(identifier) {
  return `${ARCHIVE_IIIF_ENDPOINT}/${encodeURIComponent(identifier)}/manifest.json`;
}

/**
 * Build an Allmaps Editor URL pre-loaded with the Archive.org IIIF manifest
 * and the Indian Open Maps Survey of India / OSM background layer.
 */
export function buildAllmapsEditorUrl(identifier) {
  const manifestUrl = buildIiifManifestUrl(identifier);
  return `${ALLMAPS_EDITOR_BASE}?url=${manifestUrl}&bg-preset=osm&bg-url=${ALLMAPS_BG_URL}`;
}

/**
 * Return guidance for raster georeferencing when IIIF is unavailable or single-page extraction is preferred.
 */
export function buildMapWarperNote() {
  return 'When IIIF is unavailable or a specific map plate needs standalone rectification, export the PDF page as PNG/TIFF and georeference it via MapWarper or Amche Warper (/warper/).';
}

/**
 * Extract an ISO-8601 publication date (YYYY-MM-DD) from doc, metadata, or identifier.
 */
export function extractPublicationDate(doc = {}, metadata = null, identifier = '') {
  const candidates = [
    doc?.date,
    metadata?.metadata?.date,
    doc?.publicdate,
    metadata?.metadata?.publicdate,
    identifier,
  ];

  for (const candidate of candidates) {
    if (!candidate) continue;
    const str = String(candidate);
    const match = str.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (match) {
      return `${match[1]}-${match[2]}-${match[3]}`;
    }
  }
  return null;
}

/**
 * Normalize an Archive.org search document, optional item metadata, and IIIF check
 * into a schema-compliant Gazette record.
 */
export function normalizeGazetteRecord(
  doc,
  metadata = null,
  iiifResult = null,
  { indexedAt = new Date().toISOString() } = {}
) {
  const identifier = String(doc?.identifier || metadata?.metadata?.identifier || '').trim();
  if (!identifier) {
    throw new Error('Cannot normalize Gazette record without an identifier.');
  }

  const itemMeta = metadata?.metadata || {};
  const title =
    String(doc?.title || itemMeta.title || identifier)
      .trim() || identifier;

  const descriptionParts = [
    ...toStringArray(doc?.description),
    ...toStringArray(itemMeta.description),
  ];
  const description = descriptionParts.length > 0 ? descriptionParts[0] : null;

  const formats = uniqueStrings([
    ...toStringArray(doc?.format),
    ...(Array.isArray(metadata?.files)
      ? metadata.files.map((file) => file?.format).filter(Boolean)
      : []),
  ]);

  const textCorpus = [
    title,
    ...descriptionParts,
    ...toStringArray(doc?.subject),
    ...toStringArray(itemMeta.subject),
    ...toStringArray(doc?.creator),
    ...toStringArray(itemMeta.creator),
  ];

  const geographicReferences = extractGeographicReferences(textCorpus);
  const gazetteSeries = parseGazetteSeries(
    identifier,
    itemMeta.series || itemMeta.publisher || ''
  );

  // If identifier clearly indicates a state gazette and state wasn't in text, add it
  const stateFromSeries = gazetteSeries.match(/^(.+)\s+State Gazette$/);
  if (stateFromSeries && !geographicReferences.states.includes(stateFromSeries[1])) {
    geographicReferences.states.push(stateFromSeries[1]);
  }

  const iiifAvailable =
    typeof iiifResult === 'boolean' ? iiifResult : Boolean(iiifResult?.available);
  const pageCount =
    typeof iiifResult === 'object' && iiifResult !== null && Number.isInteger(iiifResult.pageCount)
      ? iiifResult.pageCount
      : null;

  const errorMessage =
    (metadata && typeof metadata.error === 'string' && metadata.error) || null;

  let extractionStatus = 'discovered';
  if (errorMessage) {
    extractionStatus = 'error';
  } else if (iiifAvailable && geographicReferences.has_mappable_content) {
    extractionStatus = 'ready_for_georeferencing';
  } else if (iiifAvailable) {
    extractionStatus = 'iiif_available';
  } else if (metadata) {
    extractionStatus = 'metadata_fetched';
  }

  return {
    identifier,
    title,
    publication_date: extractPublicationDate(doc, metadata, identifier),
    gazette_series: gazetteSeries,
    source_url: buildSourceUrl(identifier),
    iiif_manifest_url: buildIiifManifestUrl(identifier),
    allmaps_editor_url: buildAllmapsEditorUrl(identifier),
    format: formats,
    geographic_references: geographicReferences,
    extraction_status: extractionStatus,
    indexed_at: indexedAt,
    description,
    mediatype: doc?.mediatype || itemMeta.mediatype || null,
    page_count: pageCount,
    mapwarper_note: buildMapWarperNote(),
    error: errorMessage,
  };
}

/**
 * Run the end-to-end discovery and indexing pipeline for Gazette of India items.
 */
export async function indexGazettes({
  query = '',
  collection = DEFAULT_COLLECTION,
  rows = 20,
  page = 1,
  client = null,
  fetchMetadata = true,
  checkIiif = true,
  indexedAt = new Date().toISOString(),
} = {}) {
  const archiveClient = client || createArchiveClient();
  const searchResult = await archiveClient.searchGazettes({
    query,
    collection,
    rows,
    page,
  });

  const records = [];
  for (const doc of searchResult.docs) {
    let metadata = null;
    let iiifResult = null;

    if (fetchMetadata) {
      try {
        metadata = await archiveClient.fetchItemMetadata(doc.identifier);
      } catch (error) {
        metadata = { error: error.message };
      }
    }

    if (checkIiif && !metadata?.error) {
      iiifResult = await archiveClient.checkIiifManifest(doc.identifier);
    }

    records.push(normalizeGazetteRecord(doc, metadata, iiifResult, { indexedAt }));
  }

  const byStatus = {};
  const bySeries = {};
  const byCategory = {};

  for (const record of records) {
    byStatus[record.extraction_status] = (byStatus[record.extraction_status] || 0) + 1;
    bySeries[record.gazette_series] = (bySeries[record.gazette_series] || 0) + 1;
    for (const category of record.geographic_references.categories) {
      byCategory[category] = (byCategory[category] || 0) + 1;
    }
  }

  return {
    generated_at: indexedAt,
    collection,
    query: query || null,
    search_url: searchResult.url,
    summary: {
      total_found: searchResult.numFound,
      indexed_count: records.length,
      ready_for_georeferencing_count: byStatus.ready_for_georeferencing || 0,
      by_status: byStatus,
      by_series: bySeries,
      by_category: byCategory,
    },
    records,
  };
}
