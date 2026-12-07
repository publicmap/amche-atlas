import fs from 'node:fs';
import path from 'node:path';
import Ajv from 'ajv';
import { describe, test, expect, vi } from 'vitest';

import {
  ARCHIVE_SEARCH_ENDPOINT,
  DEFAULT_COLLECTION,
  HIGH_SIGNAL_KEYWORDS,
  ArchiveHttpError,
  buildDefaultMappableQuery,
  buildSearchUrl,
  createRateLimiter,
  fetchWithRetry,
  checkIiifManifest,
  createArchiveClient,
} from '../../tools/gazette-indexer/archive-client.mjs';

import {
  parseGazetteSeries,
  extractGeographicReferences,
  buildSourceUrl,
  buildIiifManifestUrl,
  buildAllmapsEditorUrl,
  buildMapWarperNote,
  normalizeGazetteRecord,
  indexGazettes,
} from '../../tools/gazette-indexer/indexer.mjs';

import {
  parseArgs,
  createFixtureFetch,
  runCli,
} from '../../tools/gazette-indexer/cli.mjs';

const FIXTURES_DIR = path.resolve('tools/gazette-indexer/fixtures');
const SCHEMA_PATH = path.resolve('tools/gazette-indexer/schema.json');

function makeResponse(body, { status = 200, statusText = 'OK', headers = {} } = {}) {
  const normalizedHeaders = new Map(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)])
  );
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText,
    headers: {
      get: (key) => normalizedHeaders.get(String(key).toLowerCase()) ?? null,
    },
    async json() {
      return body;
    },
  };
}

describe('Gazette of India Indexer (Milestone 1)', () => {
  describe('Archive.org Search URL construction', () => {
    test('builds default search URL with collection:gazetteofindia and high-signal keywords', () => {
      const urlString = buildSearchUrl();
      const parsed = new URL(urlString);

      expect(`${parsed.origin}${parsed.pathname}`).toBe(ARCHIVE_SEARCH_ENDPOINT);
      expect(parsed.searchParams.get('output')).toBe('json');
      expect(parsed.searchParams.get('rows')).toBe('20');
      expect(parsed.searchParams.get('page')).toBe('1');

      const q = parsed.searchParams.get('q');
      expect(q).toContain(`collection:${DEFAULT_COLLECTION}`);
      for (const keyword of HIGH_SIGNAL_KEYWORDS) {
        expect(q).toContain(`"${keyword}"`);
      }
      expect(buildDefaultMappableQuery()).toBe(q);
    });

    test('wraps custom query with collection:gazetteofindia when collection clause is absent', () => {
      const parsed = new URL(
        buildSearchUrl({ query: '"BOUNDARY DESCRIPTION" AND Goa', rows: 5, page: 2 })
      );

      expect(parsed.searchParams.get('q')).toBe(
        'collection:gazetteofindia AND ("BOUNDARY DESCRIPTION" AND Goa)'
      );
      expect(parsed.searchParams.get('rows')).toBe('5');
      expect(parsed.searchParams.get('page')).toBe('2');
      expect(parsed.searchParams.getAll('fl[]')).toContain('identifier');
    });

    test('preserves explicit collection clause in custom query', () => {
      const parsed = new URL(
        buildSearchUrl({ query: 'collection:gazetteofgoa AND "Survey No"' })
      );
      expect(parsed.searchParams.get('q')).toBe('collection:gazetteofgoa AND "Survey No"');
    });
  });

  describe('HTTP retry, exponential backoff, and rate limiting', () => {
    test('retries on HTTP 429 and 503 with exponential backoff and succeeds', async () => {
      const delays = [];
      const sleep = vi.fn(async (ms) => {
        delays.push(ms);
      });

      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(makeResponse({ error: 'rate limited' }, { status: 429, statusText: 'Too Many Requests' }))
        .mockResolvedValueOnce(makeResponse({ error: 'unavailable' }, { status: 503, statusText: 'Service Unavailable' }))
        .mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));

      const res = await fetchWithRetry('https://archive.org/advancedsearch.php?q=test', {
        fetchImpl,
        retries: 3,
        baseDelayMs: 100,
        sleep,
      });

      expect(res.ok).toBe(true);
      expect(fetchImpl).toHaveBeenCalledTimes(3);
      expect(delays).toEqual([100, 200]);
    });

    test('respects Retry-After header when provided on HTTP 429', async () => {
      const delays = [];
      const sleep = vi.fn(async (ms) => {
        delays.push(ms);
      });

      const fetchImpl = vi
        .fn()
        .mockResolvedValueOnce(
          makeResponse({}, { status: 429, headers: { 'Retry-After': '2' } })
        )
        .mockResolvedValueOnce(makeResponse({ ok: true }, { status: 200 }));

      const res = await fetchWithRetry('https://archive.org/metadata/test', {
        fetchImpl,
        retries: 2,
        baseDelayMs: 50,
        sleep,
      });

      expect(res.ok).toBe(true);
      expect(delays).toEqual([2000]);
    });

    test('fails immediately without retrying on fatal HTTP 404', async () => {
      const sleep = vi.fn(async () => {});
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(makeResponse({ error: 'not found' }, { status: 404, statusText: 'Not Found' }));

      await expect(
        fetchWithRetry('https://archive.org/metadata/missing-item', {
          fetchImpl,
          retries: 3,
          baseDelayMs: 100,
          sleep,
        })
      ).rejects.toThrow(ArchiveHttpError);

      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    });

    test('paces consecutive requests with minimum interval rate limiter', async () => {
      let currentTime = 1000;
      const waits = [];
      const limiter = createRateLimiter({
        minIntervalMs: 250,
        now: () => currentTime,
        sleep: async (ms) => {
          waits.push(ms);
          currentTime += ms;
        },
      });

      const firstWait = await limiter.acquire();
      const secondWait = await limiter.acquire();
      currentTime += 100;
      const thirdWait = await limiter.acquire();

      expect(firstWait).toBe(0);
      expect(secondWait).toBe(250);
      expect(thirdWait).toBe(150);
      expect(waits).toEqual([250, 150]);
    });
  });

  describe('Gazette series parsing', () => {
    test('parses Central Extraordinary, Central Weekly, and State Gazette identifiers', () => {
      expect(parseGazetteSeries('in.gazette.central.e.2019-08-05.210456')).toBe(
        'Central Extraordinary'
      );
      expect(parseGazetteSeries('in.gazette.central.e.2017-08-10.178009')).toBe(
        'Central Extraordinary'
      );
      expect(parseGazetteSeries('in.gazette.central.w.2018-04-07.12345')).toBe(
        'Central Weekly'
      );
      expect(parseGazetteSeries('in.goa.egaz.2526-48.SI')).toBe('Goa State Gazette');
      expect(parseGazetteSeries('in.gazette.maharashtra.2021-01-15.99')).toBe(
        'Maharashtra State Gazette'
      );
      expect(parseGazetteSeries('custom-item', 'Special Series')).toBe('Special Series');
      expect(parseGazetteSeries('custom-item')).toBe('Unknown');
    });
  });

  describe('Geographic reference extraction', () => {
    test('extracts ESZ, WLS, National Park, keywords, DMS/decimal coordinates, states, and survey numbers', () => {
      const sampleText = [
        'Notification of MAP OF ECO-SENSITIVE ZONE around Bhagwan Mahaveer Wildlife Sanctuary and National Park in Goa and Karnataka.',
        'BOUNDARY DESCRIPTION and LATITUDE AND LONGITUDE OF PROMINENT LOCATIONS:',
        'Point A: 15° 29\' 32" N, 74° 12\' 05" E (15.4922, 74.2014).',
        'Land acquisition under Section 3A for National Highway NH-66 affecting Survey No. 45/2, Sy. No. 112/1A, and Khasra No. 88.',
      ].join(' ');

      const refs = extractGeographicReferences(sampleText);

      expect(refs.has_mappable_content).toBe(true);
      expect(refs.categories).toEqual(
        expect.arrayContaining([
          'eco_sensitive_zone',
          'wildlife_sanctuary',
          'national_park',
          'land_acquisition',
          'public_infrastructure',
        ])
      );
      expect(refs.matched_keywords).toEqual(
        expect.arrayContaining([
          'MAP OF ECO-SENSITIVE ZONE',
          'BOUNDARY DESCRIPTION',
          'LATITUDE AND LONGITUDE OF PROMINENT LOCATIONS',
        ])
      );
      expect(refs.coordinates).toEqual(
        expect.arrayContaining([
          '15° 29\' 32" N',
          '74° 12\' 05" E',
          '15.4922, 74.2014',
        ])
      );
      expect(refs.states).toEqual(expect.arrayContaining(['Goa', 'Karnataka']));
      expect(refs.survey_numbers).toEqual(
        expect.arrayContaining(['Survey No. 45/2', 'Sy. No. 112/1A', 'Khasra No. 88'])
      );
    });

    test('returns has_mappable_content=false for non-geographic administrative notices', () => {
      const refs = extractGeographicReferences(
        'Appointment of Joint Secretary in the Department of Revenue effective immediately.'
      );
      expect(refs.has_mappable_content).toBe(false);
      expect(refs.categories).toEqual([]);
      expect(refs.coordinates).toEqual([]);
      expect(refs.survey_numbers).toEqual([]);
    });
  });

  describe('IIIF, Archive.org, and Allmaps URL generation', () => {
    test('generates exact Allmaps editor and IIIF manifest URLs', () => {
      const id = 'in.gazette.central.e.2019-08-05.210456';
      expect(buildSourceUrl(id)).toBe(`https://archive.org/details/${id}`);
      expect(buildIiifManifestUrl(id)).toBe(
        `https://iiif.archive.org/iiif/${id}/manifest.json`
      );
      expect(buildAllmapsEditorUrl(id)).toBe(
        `https://editor.allmaps.org/images?url=https://iiif.archive.org/iiif/${id}/manifest.json&bg-preset=osm&bg-url=https://indianopenmaps.fly.dev/soi/osm/{z}/{x}/{y}.webp`
      );
      expect(buildMapWarperNote()).toContain('MapWarper');
    });

    test('checkIiifManifest returns available=false gracefully on 404', async () => {
      const fetchImpl = vi
        .fn()
        .mockResolvedValue(makeResponse({ error: 'missing' }, { status: 404 }));
      const result = await checkIiifManifest('in.gazette.missing.1', {
        fetchImpl,
        retries: 0,
      });

      expect(result.available).toBe(false);
      expect(result.pageCount).toBeNull();
      expect(result.manifestUrl).toBe(
        'https://iiif.archive.org/iiif/in.gazette.missing.1/manifest.json'
      );
    });
  });

  describe('Schema validation and end-to-end offline indexing pipeline', () => {
    const schema = JSON.parse(fs.readFileSync(SCHEMA_PATH, 'utf8'));
    const ajv = new Ajv({ allErrors: true });
    const validateRecord = ajv.compile(schema);

    test('indexes all offline fixtures and validates every record against schema.json', async () => {
      const fetchImpl = await createFixtureFetch(FIXTURES_DIR);
      const client = createArchiveClient({
        fetchImpl,
        minIntervalMs: 0,
        retries: 0,
      });

      const result = await indexGazettes({
        client,
        rows: 10,
        indexedAt: '2026-04-01T00:00:00.000Z',
      });

      expect(result.summary.total_found).toBe(3);
      expect(result.summary.indexed_count).toBe(3);
      expect(result.summary.ready_for_georeferencing_count).toBe(3);
      expect(result.summary.by_series['Central Extraordinary']).toBe(2);
      expect(result.summary.by_series['Goa State Gazette']).toBe(1);
      expect(result.records).toHaveLength(3);

      for (const record of result.records) {
        const isValid = validateRecord(record);
        expect(isValid, JSON.stringify(validateRecord.errors, null, 2)).toBe(true);
        expect(record.extraction_status).toBe('ready_for_georeferencing');
        expect(record.page_count).toBeGreaterThan(0);
      }

      const goaRecord = result.records.find((r) => r.identifier === 'in.goa.egaz.2526-48.SI');
      expect(goaRecord.gazette_series).toBe('Goa State Gazette');
      expect(goaRecord.geographic_references.states).toContain('Goa');
      expect(goaRecord.geographic_references.survey_numbers).toContain('Survey No. 45/2');
    });

    test('assigns correct extraction_status for metadata_fetched, iiif_available, and error states', () => {
      const baseDoc = {
        identifier: 'in.gazette.central.w.2020-01-01.100',
        title: 'Routine Administrative Appointment Notice',
        date: '2020-01-01',
        format: ['Text PDF'],
      };

      const fetchedOnly = normalizeGazetteRecord(
        baseDoc,
        { metadata: baseDoc },
        { available: false, pageCount: null },
        { indexedAt: '2026-04-01T00:00:00.000Z' }
      );
      expect(fetchedOnly.extraction_status).toBe('metadata_fetched');
      expect(validateRecord(fetchedOnly)).toBe(true);

      const iiifOnly = normalizeGazetteRecord(
        baseDoc,
        { metadata: baseDoc },
        { available: true, pageCount: 2 },
        { indexedAt: '2026-04-01T00:00:00.000Z' }
      );
      expect(iiifOnly.extraction_status).toBe('iiif_available');
      expect(validateRecord(iiifOnly)).toBe(true);

      const errorRecord = normalizeGazetteRecord(
        baseDoc,
        { error: 'HTTP 503 Service Unavailable' },
        null,
        { indexedAt: '2026-04-01T00:00:00.000Z' }
      );
      expect(errorRecord.extraction_status).toBe('error');
      expect(errorRecord.error).toBe('HTTP 503 Service Unavailable');
      expect(validateRecord(errorRecord)).toBe(true);
    });

    test('CLI parses flags and runs end-to-end against --offline-fixture', async () => {
      const parsed = parseArgs([
        '--query',
        'Eco-Sensitive Zone',
        '--rows',
        '2',
        '--offline-fixture',
        FIXTURES_DIR,
      ]);
      expect(parsed.query).toBe('Eco-Sensitive Zone');
      expect(parsed.rows).toBe(2);
      expect(parsed.offlineFixture).toBe(FIXTURES_DIR);

      let output = '';
      const stdout = {
        write(chunk) {
          output += chunk;
        },
      };

      const result = await runCli(
        ['--offline-fixture', FIXTURES_DIR, '--rows', '2'],
        { stdout }
      );

      expect(result.records).toHaveLength(2);
      const parsedJson = JSON.parse(output);
      expect(parsedJson.summary.indexed_count).toBe(2);
      for (const record of parsedJson.records) {
        expect(validateRecord(record)).toBe(true);
      }
    });
  });
});
