/**
 * Internet Archive API client for discovering and inspecting
 * Gazette of India notifications (`collection:gazetteofindia`).
 *
 * Zero external dependencies — uses built-in Node.js fetch/URL APIs.
 */

export const ARCHIVE_SEARCH_ENDPOINT = 'https://archive.org/advancedsearch.php';
export const ARCHIVE_METADATA_ENDPOINT = 'https://archive.org/metadata';
export const ARCHIVE_IIIF_ENDPOINT = 'https://iiif.archive.org/iiif';
export const DEFAULT_COLLECTION = 'gazetteofindia';

export const DEFAULT_FIELDS = [
  'identifier',
  'title',
  'date',
  'publicdate',
  'description',
  'subject',
  'mediatype',
  'format',
  'collection',
  'creator',
];

export const HIGH_SIGNAL_KEYWORDS = [
  'MAP OF ECO-SENSITIVE ZONE',
  'BOUNDARY DESCRIPTION',
  'latitudes and longitudes',
  'boundary details',
  'List of geo-coordinates',
  'LATITUDE AND LONGITUDE OF PROMINENT LOCATIONS',
  'GEO-COORDINATES OF PROMINENT LOCATIONS',
];

export class ArchiveHttpError extends Error {
  constructor(message, { status, statusText = '', url = '', retryable = false } = {}) {
    super(message);
    this.name = 'ArchiveHttpError';
    this.status = status;
    this.statusText = statusText;
    this.url = url;
    this.retryable = retryable;
  }
}

/**
 * Build a default Archive.org Lucene query targeting high-signal mappable Gazettes.
 */
export function buildDefaultMappableQuery(collection = DEFAULT_COLLECTION) {
  const keywordClauses = HIGH_SIGNAL_KEYWORDS.map((kw) => `"${kw}"`).join(' OR ');
  return `collection:${collection} AND (${keywordClauses})`;
}

/**
 * Build an Archive.org Advanced Search API URL.
 */
export function buildSearchUrl({
  query = '',
  collection = DEFAULT_COLLECTION,
  rows = 20,
  page = 1,
  fields = DEFAULT_FIELDS,
  sort = 'date desc',
} = {}) {
  const trimmedQuery = typeof query === 'string' ? query.trim() : '';
  let fullQuery;

  if (!trimmedQuery) {
    fullQuery = buildDefaultMappableQuery(collection);
  } else if (/\bcollection:/i.test(trimmedQuery)) {
    fullQuery = trimmedQuery;
  } else {
    fullQuery = `collection:${collection} AND (${trimmedQuery})`;
  }

  const url = new URL(ARCHIVE_SEARCH_ENDPOINT);
  url.searchParams.set('q', fullQuery);
  for (const field of fields) {
    url.searchParams.append('fl[]', field);
  }
  if (sort) {
    url.searchParams.append('sort[]', sort);
  }
  url.searchParams.set('rows', String(Math.max(1, Number(rows) || 20)));
  url.searchParams.set('page', String(Math.max(1, Number(page) || 1)));
  url.searchParams.set('output', 'json');

  return url.toString();
}

/**
 * Create a minimum-interval rate limiter to avoid hammering Archive.org.
 */
export function createRateLimiter({
  minIntervalMs = 250,
  now = () => Date.now(),
  sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
} = {}) {
  let nextAllowedTime = 0;

  return {
    async acquire() {
      const current = now();
      const waitMs = Math.max(0, nextAllowedTime - current);
      nextAllowedTime = Math.max(current, nextAllowedTime) + minIntervalMs;
      if (waitMs > 0) {
        await sleep(waitMs);
      }
      return waitMs;
    },
    reset() {
      nextAllowedTime = 0;
    },
  };
}

function isRetryableStatus(status) {
  return status === 429 || (status >= 500 && status <= 599);
}

function parseRetryAfterMs(response) {
  const header = response?.headers?.get?.('retry-after');
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return seconds * 1000;
  }
  return null;
}

/**
 * Fetch a URL with exponential backoff retries on HTTP 429, 5xx, and network errors.
 * Non-retryable 4xx responses (such as 404) fail immediately.
 */
export async function fetchWithRetry(
  url,
  {
    fetchImpl = globalThis.fetch,
    retries = 3,
    baseDelayMs = 250,
    timeoutMs = 15000,
    sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    rateLimiter = null,
    headers = {},
  } = {}
) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('A valid fetch implementation is required.');
  }

  let lastError;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (rateLimiter) {
      await rateLimiter.acquire();
    }

    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    let timeoutId = null;

    if (controller && timeoutMs > 0) {
      timeoutId = setTimeout(() => controller.abort(), timeoutMs);
    }

    try {
      const response = await fetchImpl(url, {
        headers: {
          Accept: 'application/json',
          'User-Agent': 'amche-atlas-gazette-indexer/0.1 (+https://github.com/publicmap/amche-atlas)',
          ...headers,
        },
        signal: controller?.signal,
      });

      if (response.ok) {
        return response;
      }

      const retryable = isRetryableStatus(response.status);
      const httpError = new ArchiveHttpError(
        `HTTP ${response.status}${response.statusText ? ` ${response.statusText}` : ''} for ${url}`,
        {
          status: response.status,
          statusText: response.statusText || '',
          url,
          retryable,
        }
      );

      if (!retryable || attempt === retries) {
        throw httpError;
      }

      lastError = httpError;
      const retryAfterMs = parseRetryAfterMs(response);
      const delayMs = retryAfterMs !== null ? retryAfterMs : baseDelayMs * 2 ** attempt;
      await sleep(delayMs);
    } catch (error) {
      if (error instanceof ArchiveHttpError && !error.retryable) {
        throw error;
      }
      lastError = error;
      if (attempt === retries) {
        throw lastError;
      }
      const delayMs = baseDelayMs * 2 ** attempt;
      await sleep(delayMs);
    } finally {
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
    }
  }

  throw lastError;
}

/**
 * Search Archive.org for Gazette of India items.
 */
export async function searchGazettes({
  query = '',
  collection = DEFAULT_COLLECTION,
  rows = 20,
  page = 1,
  fields = DEFAULT_FIELDS,
  sort = 'date desc',
  ...requestOptions
} = {}) {
  const url = buildSearchUrl({ query, collection, rows, page, fields, sort });
  const response = await fetchWithRetry(url, requestOptions);
  const payload = await response.json();
  const body = payload?.response || {};

  return {
    url,
    numFound: Number(body.numFound) || 0,
    start: Number(body.start) || 0,
    docs: Array.isArray(body.docs) ? body.docs : [],
  };
}

/**
 * Fetch detailed item metadata from Archive.org Metadata API.
 */
export async function fetchItemMetadata(identifier, requestOptions = {}) {
  if (!identifier || typeof identifier !== 'string') {
    throw new Error('A non-empty Archive.org identifier is required.');
  }
  const url = `${ARCHIVE_METADATA_ENDPOINT}/${encodeURIComponent(identifier)}`;
  const response = await fetchWithRetry(url, requestOptions);
  return response.json();
}

/**
 * Check whether an Archive.org IIIF Presentation manifest exists for an item.
 */
export async function checkIiifManifest(identifier, requestOptions = {}) {
  if (!identifier || typeof identifier !== 'string') {
    throw new Error('A non-empty Archive.org identifier is required.');
  }
  const manifestUrl = `${ARCHIVE_IIIF_ENDPOINT}/${encodeURIComponent(identifier)}/manifest.json`;

  try {
    const response = await fetchWithRetry(manifestUrl, {
      retries: 1,
      ...requestOptions,
    });
    const manifest = await response.json();
    const v2Canvases = manifest?.sequences?.[0]?.canvases;
    const v3Items = manifest?.items;
    const pageCount = Array.isArray(v2Canvases)
      ? v2Canvases.length
      : Array.isArray(v3Items)
        ? v3Items.length
        : null;

    return {
      available: Boolean(manifest && (manifest['@id'] || manifest.id || pageCount !== null)),
      manifestUrl,
      pageCount,
      manifest,
    };
  } catch (error) {
    return {
      available: false,
      manifestUrl,
      pageCount: null,
      error: error.message,
    };
  }
}

/**
 * Convenience factory bundling a shared rate limiter with Archive.org API methods.
 */
export function createArchiveClient(defaultOptions = {}) {
  const rateLimiter =
    defaultOptions.rateLimiter !== undefined
      ? defaultOptions.rateLimiter
      : createRateLimiter({ minIntervalMs: defaultOptions.minIntervalMs ?? 250 });

  const shared = { ...defaultOptions, rateLimiter };

  return {
    rateLimiter,
    searchGazettes: (params = {}) => searchGazettes({ ...shared, ...params }),
    fetchItemMetadata: (identifier, opts = {}) =>
      fetchItemMetadata(identifier, { ...shared, ...opts }),
    checkIiifManifest: (identifier, opts = {}) =>
      checkIiifManifest(identifier, { ...shared, ...opts }),
  };
}
