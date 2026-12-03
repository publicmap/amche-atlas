import { isLegendHtml, legendHtmlElement } from './legend-html.js';

const WIDTH = 400;
const HEIGHT = 200;

export function isHeaderHtml(value) {
    return isLegendHtml(value);
}

/** A CSS image for a headerImage: `url(...)` of an image, or of an SVG that draws the sanitized HTML. */
export function headerImageCss(value) {
    if (!isHeaderHtml(value)) return `url("${String(value).replace(/"/g, '%22')}")`;
    const body = legendHtmlElement(value);
    body.setAttribute('xmlns', 'http://www.w3.org/1999/xhtml');
    body.setAttribute('style', `width:${WIDTH}px;height:${HEIGHT}px;overflow:hidden;font:14px sans-serif;color:#fff;`);
    const markup = new XMLSerializer().serializeToString(body);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}"><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`;
    return `url("data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}")`;
}
