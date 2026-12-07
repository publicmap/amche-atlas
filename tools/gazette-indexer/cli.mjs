#!/usr/bin/env node

/**
 * CLI for the Gazette of India discovery & indexing prototype.
 *
 * Usage:
 *   node tools/gazette-indexer/cli.mjs --offline-fixture tools/gazette-indexer/fixtures
 *   node tools/gazette-indexer/cli.mjs --query "Eco-Sensitive Zone" --rows 10 --out index.json
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { DEFAULT_COLLECTION, createArchiveClient } from './archive-client.mjs';
import { indexGazettes } from './indexer.mjs';

export function parseArgs(argv = []) {
  const options = {
    query: '',
    collection: DEFAULT_COLLECTION,
    rows: 20,
    page: 1,
    out: null,
    offlineFixture: null,
    skipMetadata: false,
    skipIiif: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--query' && i + 1 < argv.length) {
      options.query = argv[++i];
    } else if (arg === '--collection' && i + 1 < argv.length) {
      options.collection = argv[++i];
    } else if (arg === '--rows' && i + 1 < argv.length) {
      options.rows = Number(argv[++i]) || 20;
    } else if (arg === '--page' && i + 1 < argv.length) {
      options.page = Number(argv[++i]) || 1;
    } else if (arg === '--out' && i + 1 < argv.length) {
      options.out = argv[++i];
    } else if (arg === '--offline-fixture' && i + 1 < argv.length) {
      options.offlineFixture = argv[++i];
    } else if (arg === '--skip-metadata') {
      options.skipMetadata = true;
    } else if (arg === '--skip-iiif') {
      options.skipIiif = true;
    } else {
      throw new Error(`Unknown or incomplete argument: ${arg}`);
    }
  }

  return options;
}

export function getHelpText() {
  return [
    'Amche Atlas — Gazette of India Discovery & Indexing CLI (Milestone 1)',
    '',
    'Usage:',
    '  node tools/gazette-indexer/cli.mjs [options]',
    '',
    'Options:',
    '  --query <lucene>          Archive.org search query (defaults to high-signal mappable keywords)',
    '  --collection <name>       Archive.org collection (default: gazetteofindia)',
    '  --rows <n>                Maximum search results to index (default: 20)',
    '  --page <n>                Search result page number (default: 1)',
    '  --out <path>              Write indexed JSON output to file instead of stdout',
    '  --offline-fixture <path>  Run offline against a fixture directory or search-response JSON file',
    '  --skip-metadata           Skip Archive.org /metadata/<id> calls',
    '  --skip-iiif               Skip Archive.org IIIF manifest availability checks',
    '  -h, --help                Show this help message',
  ].join('\n');
}

function makeJsonResponse(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    statusText: status === 200 ? 'OK' : 'Not Found',
    headers: { get: () => null },
    async json() {
      return data;
    },
  };
}

/**
 * Create an offline fetch implementation backed by local JSON fixtures.
 * Accepts either a fixtures directory (with search-response.json, metadata/, iiif/)
 * or a direct path to a search-response JSON file.
 */
export async function createFixtureFetch(fixturePath) {
  const resolved = path.resolve(fixturePath);
  const stat = await fs.stat(resolved);
  const baseDir = stat.isDirectory() ? resolved : path.dirname(resolved);
  const searchFile = stat.isDirectory() ? path.join(resolved, 'search-response.json') : resolved;

  return async function fixtureFetch(url) {
    const parsedUrl = new URL(url);

    if (parsedUrl.pathname.includes('advancedsearch.php')) {
      const raw = await fs.readFile(searchFile, 'utf8');
      const data = JSON.parse(raw);
      const rows = Number(parsedUrl.searchParams.get('rows')) || 20;
      if (data?.response?.docs && Array.isArray(data.response.docs)) {
        return makeJsonResponse({
          ...data,
          response: {
            ...data.response,
            docs: data.response.docs.slice(0, rows),
          },
        });
      }
      return makeJsonResponse(data);
    }

    const metadataMatch = parsedUrl.pathname.match(/^\/metadata\/(.+)$/);
    if (metadataMatch) {
      const id = decodeURIComponent(metadataMatch[1]);
      const metaPath = path.join(baseDir, 'metadata', `${id}.json`);
      try {
        const raw = await fs.readFile(metaPath, 'utf8');
        return makeJsonResponse(JSON.parse(raw));
      } catch {
        return makeJsonResponse({ error: `Metadata fixture not found for ${id}` }, 404);
      }
    }

    const iiifMatch = parsedUrl.pathname.match(/^\/iiif\/(.+)\/manifest\.json$/);
    if (iiifMatch) {
      const id = decodeURIComponent(iiifMatch[1]);
      const iiifPath = path.join(baseDir, 'iiif', `${id}.json`);
      try {
        const raw = await fs.readFile(iiifPath, 'utf8');
        return makeJsonResponse(JSON.parse(raw));
      } catch {
        return makeJsonResponse({ error: `IIIF fixture not found for ${id}` }, 404);
      }
    }

    return makeJsonResponse({ error: `Unsupported fixture URL: ${url}` }, 404);
  };
}

export async function runCli(argv = process.argv.slice(2), { stdout = process.stdout } = {}) {
  const options = parseArgs(argv);

  if (options.help) {
    stdout.write(`${getHelpText()}\n`);
    return null;
  }

  let client;
  if (options.offlineFixture) {
    const fetchImpl = await createFixtureFetch(options.offlineFixture);
    client = createArchiveClient({
      fetchImpl,
      minIntervalMs: 0,
      retries: 0,
    });
  } else {
    client = createArchiveClient();
  }

  const result = await indexGazettes({
    query: options.query,
    collection: options.collection,
    rows: options.rows,
    page: options.page,
    client,
    fetchMetadata: !options.skipMetadata,
    checkIiif: !options.skipIiif,
  });

  const serialized = `${JSON.stringify(result, null, 2)}\n`;

  if (options.out) {
    const outPath = path.resolve(options.out);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, serialized, 'utf8');
  } else {
    stdout.write(serialized);
  }

  return result;
}

const isDirectExecution =
  process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
  runCli().catch((error) => {
    console.error(`Error: ${error.message}`);
    process.exitCode = 1;
  });
}
