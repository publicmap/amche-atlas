// @vitest-environment jsdom

import { describe, it, expect } from 'vitest';
import { isLegendHtml, legendHtmlElement } from '../legend-html.js';
import { LayerLegend } from '../layer-legend.js';

describe('legend html', () => {
    it('tells HTML from a URL', () => {
        expect(isLegendHtml('<div>x</div>')).toBe(true);
        expect(isLegendHtml('  <p>x</p>')).toBe(true);
        expect(isLegendHtml('assets/legend.png')).toBe(false);
        expect(isLegendHtml('https://example.com/legend.png')).toBe(false);
        expect(isLegendHtml(null)).toBe(false);
    });

    it('keeps layout, text and colours', () => {
        const el = legendHtmlElement('<div style="display:flex;gap:6px"><span style="width:16px;background:#2b83ba"></span><span>Very Low</span></div>');
        expect(el.textContent).toBe('Very Low');
        expect(el.querySelector('span').getAttribute('style')).toContain('background:#2b83ba');
    });

    it('drops scripts, handlers, unsafe links and positioning', () => {
        const el = legendHtmlElement(
            '<div onclick="x()" style="position:fixed;top:0;color:red;background:url(https://evil/x.png)">hi<script>alert(1)</script>' +
            '<a href="javascript:alert(1)">bad</a><a href="https://example.com/a">ok</a><img src="javascript:x" onerror="y()"><iframe src="https://evil"></iframe></div>'
        );
        const html = el.innerHTML;
        expect(html).not.toMatch(/script|onclick|onerror|iframe|javascript:|url\(|position|top:/i);
        expect(el.querySelector('div').getAttribute('style')).toBe('color:red');
        const links = [...el.querySelectorAll('a')];
        expect(links[0].hasAttribute('href')).toBe(false);
        expect(links[1].getAttribute('href')).toBe('https://example.com/a');
        expect(links[1].getAttribute('rel')).toContain('noopener');
    });

    it('is what a layer legend shows for an html legendImage', () => {
        const legend = LayerLegend.generate({ id: 'x', type: 'gee-app', legendImage: '<div><b>Class</b></div>' });
        expect(legend.querySelector('.legend-html b').textContent).toBe('Class');
        expect(legend.querySelector('img')).toBeNull();
    });
});
