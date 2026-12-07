import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '../..');
const COURSE_DIR = path.resolve(REPO_ROOT, 'docs/training-course');
const CONFIG_DIR = path.resolve(REPO_ROOT, 'config');

const MODULE_FILES = [
    '01-introduction.md',
    '02-navigating-the-map.md',
    '03-finding-property-gps.md',
    '04-finding-property-survey-number.md',
    '05-regional-plans-restrictions.md',
    '06-slope-and-crz.md',
    '07-importing-printed-maps-mapwarper.md',
    '08-importing-kml-google-earth.md',
    '09-deforestation-environmental-layers.md',
    '10-sharing-locations-map-views.md'
];

const REQUIRED_SECTIONS = [
    '## Learning Objective',
    '## Prerequisites',
    '## Step-by-Step Instructions',
    '## Practical Example',
    '## Expected Outcome',
    '## Common Mistakes',
    '## Official Links and Resources'
];

const DYNAMIC_LAYER_SERVICES = new Set(['allmaps', 'mapwarper', 'osm']);

function loadAllAtlasLayerIds() {
    const ids = new Set();
    const files = fs.readdirSync(CONFIG_DIR).filter(f => f.endsWith('.atlas.json'));
    for (const file of files) {
        const atlas = JSON.parse(fs.readFileSync(path.join(CONFIG_DIR, file), 'utf8'));
        for (const layer of atlas.layers || []) {
            if (layer && typeof layer.id === 'string' && layer.id.trim()) {
                ids.add(layer.id.trim());
            }
        }
    }
    return ids;
}

function extractRelativeMarkdownLinks(markdown) {
    const links = [];
    const re = /\[[^\]]*\]\(([^)\s]+)\)/g;
    let match;
    while ((match = re.exec(markdown)) !== null) {
        const target = match[1];
        if (target.startsWith('./') || target.startsWith('../')) {
            const withoutHash = target.split('#')[0];
            if (withoutHash) {
                links.push(withoutHash);
            }
        }
    }
    return links;
}

function splitLayerParam(layersValue) {
    const entries = [];
    let current = '';
    let braceDepth = 0;
    for (const ch of layersValue) {
        if (ch === '{') braceDepth++;
        if (ch === '}') braceDepth--;
        if (ch === ',' && braceDepth === 0) {
            if (current.trim()) entries.push(current.trim());
            current = '';
        } else {
            current += ch;
        }
    }
    if (current.trim()) entries.push(current.trim());
    return entries;
}

function extractLayerReferencesFromUrl(urlString) {
    const refs = [];
    const parsed = new URL(urlString);
    const layersParam = parsed.searchParams.get('layers');
    if (layersParam) {
        for (const entry of splitLayerParam(layersParam)) {
            if (entry.startsWith('{')) {
                const obj = JSON.parse(entry);
                if (obj.id && !obj.type) {
                    refs.push(obj.id);
                }
            } else if (entry.includes(':')) {
                const [service, id] = entry.split(':', 2);
                if (!DYNAMIC_LAYER_SERVICES.has(service) || !id || id.includes('<')) {
                    if (!id?.includes('<')) {
                        refs.push(entry);
                    }
                }
            } else if (!entry.includes('<')) {
                refs.push(entry);
            }
        }
    }

    const compareParam = parsed.searchParams.get('compare');
    if (compareParam && !compareParam.includes('<')) {
        refs.push(compareParam.trim());
    }

    return refs;
}

describe('Amche Atlas training course documentation', () => {
    const allLayerIds = loadAllAtlasLayerIds();

    it('includes README.md and all 10 module files', () => {
        expect(fs.existsSync(path.join(COURSE_DIR, 'README.md'))).toBe(true);
        for (const file of MODULE_FILES) {
            expect(
                fs.existsSync(path.join(COURSE_DIR, file)),
                `Missing training course module: ${file}`
            ).toBe(true);
        }
    });

    it('links all 10 modules from docs/training-course/README.md', () => {
        const readme = fs.readFileSync(path.join(COURSE_DIR, 'README.md'), 'utf8');
        for (const file of MODULE_FILES) {
            expect(readme, `README.md is missing link to ${file}`).toContain(`./${file}`);
        }
    });

    it('ensures every module contains all 7 required section headings', () => {
        for (const file of MODULE_FILES) {
            const content = fs.readFileSync(path.join(COURSE_DIR, file), 'utf8');
            for (const heading of REQUIRED_SECTIONS) {
                const re = new RegExp(`^${heading.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm');
                expect(
                    re.test(content),
                    `${file} is missing required heading "${heading}"`
                ).toBe(true);
            }
        }
    });

    it('ensures every relative Markdown link resolves to an existing file', () => {
        const filesToCheck = ['README.md', ...MODULE_FILES];
        for (const file of filesToCheck) {
            const fullPath = path.join(COURSE_DIR, file);
            const content = fs.readFileSync(fullPath, 'utf8');
            const relLinks = extractRelativeMarkdownLinks(content);
            for (const link of relLinks) {
                const resolved = path.resolve(path.dirname(fullPath), link);
                expect(
                    fs.existsSync(resolved),
                    `Broken relative link "${link}" in ${file} (resolved to ${resolved})`
                ).toBe(true);
            }
        }
    });

    it('ensures every amche.in URL layer reference corresponds to a real atlas layer ID', () => {
        const filesToCheck = ['README.md', ...MODULE_FILES];
        const urlRe = /https:\/\/amche\.in\/[^\s)>"\]]+/g;
        const checkedRefs = [];

        for (const file of filesToCheck) {
            const content = fs.readFileSync(path.join(COURSE_DIR, file), 'utf8');
            let match;
            while ((match = urlRe.exec(content)) !== null) {
                const rawUrl = match[0].replace(/[.,;]+$/, '');
                if (rawUrl.includes('<')) continue;
                const refs = extractLayerReferencesFromUrl(rawUrl);
                for (const layerId of refs) {
                    checkedRefs.push({ file, layerId });
                    expect(
                        allLayerIds.has(layerId),
                        `Unknown layer ID "${layerId}" in URL inside ${file}: ${rawUrl}`
                    ).toBe(true);
                }
            }
        }

        expect(checkedRefs.length).toBeGreaterThan(0);
    });

    it('ensures backticked layer IDs listed in module inventories exist in atlas configs', () => {
        const listedLayerRe = /^\s*[-*]\s+`([a-z0-9][a-z0-9.-]*)`\s+\(\*\*/gm;
        const checkedIds = [];
        for (const file of MODULE_FILES) {
            const content = fs.readFileSync(path.join(COURSE_DIR, file), 'utf8');
            let match;
            while ((match = listedLayerRe.exec(content)) !== null) {
                const layerId = match[1];
                checkedIds.push({ file, layerId });
                expect(
                    allLayerIds.has(layerId),
                    `Unknown backticked layer ID "${layerId}" in ${file}`
                ).toBe(true);
            }
        }
        expect(checkedIds.length).toBeGreaterThan(0);
    });

    it('ensures backticked inline layer JSON references use real atlas layer IDs', () => {
        const jsonLayerRe = /`\{"id":"([^"]+)"[^`]*\}`/g;
        for (const file of MODULE_FILES) {
            const content = fs.readFileSync(path.join(COURSE_DIR, file), 'utf8');
            let match;
            while ((match = jsonLayerRe.exec(content)) !== null) {
                const layerId = match[1];
                expect(
                    allLayerIds.has(layerId),
                    `Unknown inline JSON layer ID "${layerId}" in ${file}`
                ).toBe(true);
            }
        }
    });
});
