#!/usr/bin/env node

/**
 * CLI runner for Goa Urban LULC Analysis (Issue #198)
 *
 * Usage:
 *   node scripts/lulc-goa/run-analysis.mjs \
 *     --boundaries <path-to-census-2011-urban.geojson> \
 *     --lulc <path-to-worldcover-lulc.geojson> \
 *     --output-dir <path-to-output-dir>
 */

import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzeUrbanLulc, formatSummaryCsv } from './lulc-analyzer.mjs';

const USAGE = `
Goa Urban LULC Analysis CLI (Issue #198)

Usage:
  node scripts/lulc-goa/run-analysis.mjs \\
    --boundaries <path> \\
    --lulc <path> \\
    --output-dir <path>

Options:
  --boundaries <path>   Path to Census 2011 Goa urban boundaries GeoJSON (EPSG:4326)
  --lulc <path>         Path to ESA WorldCover / LULC GeoJSON polygons or grid (EPSG:4326)
  --output-dir <path>   Directory to write summary.json and summary.csv
  --help, -h            Show this help message
`.trim();

export function parseArgs(argv) {
    const args = {
        boundaries: null,
        lulc: null,
        outputDir: null,
        help: false
    };

    for (let i = 0; i < argv.length; i++) {
        const token = argv[i];
        if (token === '--help' || token === '-h') {
            args.help = true;
        } else if (token === '--boundaries') {
            args.boundaries = argv[++i] || null;
        } else if (token === '--lulc') {
            args.lulc = argv[++i] || null;
        } else if (token === '--output-dir') {
            args.outputDir = argv[++i] || null;
        } else {
            throw new Error(`Unknown CLI argument: ${token}`);
        }
    }

    return args;
}

export function runAnalysisCli(argv = process.argv.slice(2)) {
    const args = parseArgs(argv);
    if (args.help) {
        console.log(USAGE);
        return { exitCode: 0 };
    }

    const missing = [];
    if (!args.boundaries) missing.push('--boundaries');
    if (!args.lulc) missing.push('--lulc');
    if (!args.outputDir) missing.push('--output-dir');
    if (missing.length > 0) {
        throw new Error(`Missing required argument(s): ${missing.join(', ')}\n\n${USAGE}`);
    }

    const boundariesPath = path.resolve(args.boundaries);
    const lulcPath = path.resolve(args.lulc);
    const outputDir = path.resolve(args.outputDir);

    const boundariesGeoJson = JSON.parse(fs.readFileSync(boundariesPath, 'utf8'));
    const lulcGeoJson = JSON.parse(fs.readFileSync(lulcPath, 'utf8'));

    const result = analyzeUrbanLulc(boundariesGeoJson, lulcGeoJson);

    const enrichedResult = {
        ...result,
        metadata: {
            ...result.metadata,
            generated_at: new Date().toISOString(),
            inputs: {
                boundaries: path.basename(boundariesPath),
                lulc: path.basename(lulcPath)
            }
        }
    };

    fs.mkdirSync(outputDir, { recursive: true });

    const jsonPath = path.join(outputDir, 'summary.json');
    const csvPath = path.join(outputDir, 'summary.csv');

    fs.writeFileSync(jsonPath, `${JSON.stringify(enrichedResult, null, 2)}\n`, 'utf8');
    fs.writeFileSync(csvPath, formatSummaryCsv(enrichedResult), 'utf8');

    return {
        exitCode: 0,
        jsonPath,
        csvPath,
        result: enrichedResult
    };
}

const isDirectExecution =
    process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isDirectExecution) {
    try {
        const outcome = runAnalysisCli(process.argv.slice(2));
        if (outcome.jsonPath) {
            const summary = outcome.result.goa_urban_summary;
            console.log(`Analyzed ${summary.unit_count} urban unit(s).`);
            console.log(`Deduplicated urban area: ${summary.deduplicated_urban_area_sq_km} sq km`);
            console.log(`Classified area: ${summary.classified_area_sq_km} sq km`);
            console.log(`Nodata / uncovered area: ${summary.nodata_area_sq_km} sq km (${summary.nodata_pct_of_urban}%)`);
            if (outcome.result.metadata.synthetic) {
                console.warn('WARNING: Input data is marked SYNTHETIC. Output is for testing only and does not represent real Goa LULC estimates.');
            }
            if (outcome.result.warnings.length > 0) {
                console.warn(`Warnings (${outcome.result.warnings.length}):`);
                for (const w of outcome.result.warnings) {
                    console.warn(`  - ${w}`);
                }
            }
            console.log(`Wrote:\n  - ${outcome.jsonPath}\n  - ${outcome.csvPath}`);
        }
        process.exit(outcome.exitCode);
    } catch (error) {
        console.error(`Error: ${error.message}`);
        process.exit(1);
    }
}
