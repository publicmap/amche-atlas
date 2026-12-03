// @vitest-environment jsdom
import { describe, it, expect } from 'vitest';
import { headerImageCss, isHeaderHtml } from '../header-image.js';

describe('headerImageCss', () => {
    it('wraps an image URL', () => {
        expect(headerImageCss('https://x.test/a.jpg')).toBe('url("https://x.test/a.jpg")');
        expect(isHeaderHtml('https://x.test/a.jpg')).toBe(false);
    });
    it('draws HTML as an svg and strips scripts', () => {
        const css = headerImageCss('<div style="background:linear-gradient(90deg,#f00,#00f)">Goa<script>alert(1)</script></div>');
        const svg = decodeURIComponent(css.slice(css.indexOf(',') + 1, -2));
        expect(css).toContain('data:image/svg+xml');
        expect(svg).toContain('linear-gradient');
        expect(svg).toContain('Goa');
        expect(svg).not.toContain('script');
    });
});
