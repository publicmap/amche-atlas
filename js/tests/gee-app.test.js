import { describe, it, expect } from 'vitest';
import { isGeeAppUrl, geeAppDescribeUrl } from '../gee-app.js';
import { detectLayerSourceType } from '../layer-source-resolver.js';

describe('gee-app', () => {
    it('recognises Earth Engine app links', () => {
        expect(isGeeAppUrl('https://hydrosense.users.earthengine.app/view/bioclim-atlas-india')).toBe(true);
        expect(isGeeAppUrl('https://evil.example.com/view/x')).toBe(false);
        expect(isGeeAppUrl('http://a.users.earthengine.app/view/x')).toBe(false);
        expect(detectLayerSourceType('https://hydrosense.users.earthengine.app/view/bioclim-atlas-india')).toBe('gee-app');
    });
    it('encodes params in the describe url', () => {
        const u = new URL(geeAppDescribeUrl({ url: 'https://a.users.earthengine.app/view/x', params: { Band: 'b1' } }));
        expect(JSON.parse(u.searchParams.get('params'))).toEqual({ Band: 'b1' });
    });
});
