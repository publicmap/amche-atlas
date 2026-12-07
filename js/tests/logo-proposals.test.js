import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { JSDOM } from 'jsdom';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROPOSALS_DIR = path.resolve(__dirname, '../../assets/img/logo-proposals');

const CONCEPTS = [
    'concept-1-laterite-pin',
    'concept-2-folded-atlas',
    'concept-3-konkan-contour',
];

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function parsePngHeader(filePath) {
    const buf = fs.readFileSync(filePath);
    expect(buf.length, `${filePath} should be a non-trivial PNG file`).toBeGreaterThan(100);
    expect(buf.subarray(0, 8).equals(PNG_SIGNATURE), `${filePath} must have a valid PNG signature`).toBe(true);
    expect(buf.subarray(12, 16).toString('ascii'), `${filePath} must start with IHDR chunk`).toBe('IHDR');

    return {
        width: buf.readUInt32BE(16),
        height: buf.readUInt32BE(20),
        bitDepth: buf[24],
        colorType: buf[25],
        byteLength: buf.length,
    };
}

describe('Logo proposal assets (Issue #189)', () => {
    it('includes a proposals README referencing all three concepts', () => {
        const readmePath = path.join(PROPOSALS_DIR, 'README.md');
        expect(fs.existsSync(readmePath)).toBe(true);

        const readme = fs.readFileSync(readmePath, 'utf8');
        for (const concept of CONCEPTS) {
            expect(readme).toContain(concept);
        }
        expect(readme).toContain('30%');
    });

    for (const concept of CONCEPTS) {
        describe(concept, () => {
            const conceptDir = path.join(PROPOSALS_DIR, concept);
            const svgPath = path.join(conceptDir, 'logo.svg');
            const png512Path = path.join(conceptDir, 'logo-512x512.png');
            const png32Path = path.join(conceptDir, 'logo-32x32.png');

            it('contains logo.svg, logo-512x512.png, and logo-32x32.png', () => {
                expect(fs.existsSync(svgPath), `Missing ${svgPath}`).toBe(true);
                expect(fs.existsSync(png512Path), `Missing ${png512Path}`).toBe(true);
                expect(fs.existsSync(png32Path), `Missing ${png32Path}`).toBe(true);
            });

            it('provides a well-formed 512x512 vector SVG with no scripts or raster embeds', () => {
                const raw = fs.readFileSync(svgPath, 'utf8');
                const dom = new JSDOM(raw, { contentType: 'image/svg+xml' });
                const doc = dom.window.document;

                expect(doc.querySelector('parsererror')).toBeNull();

                const svg = doc.documentElement;
                expect(svg.tagName.toLowerCase()).toBe('svg');
                expect(svg.getAttribute('viewBox')).toBe('0 0 512 512');
                expect(svg.getAttribute('width')).toBe('512');
                expect(svg.getAttribute('height')).toBe('512');

                expect(doc.querySelectorAll('script').length).toBe(0);
                expect(doc.querySelectorAll('image').length).toBe(0);
                expect(doc.querySelectorAll('foreignObject').length).toBe(0);
                expect(raw).not.toMatch(/data:image\//i);

                const shapes = doc.querySelectorAll('path, circle, ellipse, rect, polygon, polyline, line');
                expect(shapes.length).toBeGreaterThan(0);
            });

            it('provides a valid 512x512 RGBA transparent PNG', () => {
                const header = parsePngHeader(png512Path);
                expect(header.width).toBe(512);
                expect(header.height).toBe(512);
                expect(header.colorType).toBe(6); // RGBA (supports alpha transparency)
                expect(header.byteLength).toBeGreaterThan(2000);
            });

            it('provides a valid 32x32 RGBA transparent PNG', () => {
                const header = parsePngHeader(png32Path);
                expect(header.width).toBe(32);
                expect(header.height).toBe(32);
                expect(header.colorType).toBe(6); // RGBA (supports alpha transparency)
                expect(header.byteLength).toBeGreaterThan(200);
            });
        });
    }
});
