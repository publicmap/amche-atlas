// @vitest-environment jsdom

import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderWikipediaSummary } from '../../config/world-wikipedia.js';

describe('wikipedia preview expansion', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        document.body.innerHTML = '';
    });

    const render = async (categories, wikibaseItem) => {
        vi.stubGlobal('fetch', vi.fn(async (url) => ({
            ok: true,
            json: async () => url.includes('rest_v1')
                ? { extract: 'City', wikibase_item: wikibaseItem }
                : url.includes('wikidata.org')
                    ? { entities: { Q1: { id: 'Q1', labels: { en: { value: 'Panaji' } } } } }
                    : { parse: { categories: categories.map((category) => ({ category })) } }
        })));
        document.body.innerHTML = await renderWikipediaSummary('Panaji');
        return document.querySelector('[data-wikipedia-preview]');
    };

    const click = (element) => {
        const event = new MouseEvent('click', { bubbles: true, cancelable: true });
        element.dispatchEvent(event);
        return event;
    };

    it('expands instead of following the first category link while collapsed', async () => {
        const preview = await render(['Cities_in_Goa', 'Capitals'], 'Q1');
        const first = preview.querySelector('[data-categories] a');
        expect(click(first).defaultPrevented).toBe(true);
        expect(preview.hasAttribute('data-collapsed')).toBe(false);
        expect(preview.querySelector('[data-preview-expand]')).toBeNull();
        expect([...preview.querySelectorAll('[data-categories] a')].every((badge) => !badge.hidden)).toBe(true);
        await vi.waitFor(() => expect(preview.querySelector('[data-wikidata-panel]').innerHTML).toContain('Panaji'));
        expect(preview.querySelector('[data-wikidata-panel]').hidden).toBe(false);
        expect(click(first).defaultPrevented).toBe(false);
    });

    it('lets a lone category link through when there is nothing to expand', async () => {
        const preview = await render(['Cities_in_Goa']);
        expect(click(preview.querySelector('[data-categories] a')).defaultPrevented).toBe(false);
    });
});
