const TAGS = new Set(['div', 'span', 'p', 'br', 'hr', 'b', 'strong', 'i', 'em', 'u', 'small', 'sub', 'sup', 'a', 'ul', 'ol', 'li',
    'table', 'thead', 'tbody', 'tr', 'td', 'th', 'img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6']);
const ATTRS = new Set(['title', 'alt', 'width', 'height', 'colspan', 'rowspan']);
const SAFE_URL = /^(https?:\/\/|\/|\.\/|\.\.\/|[\w-]+\/|data:image\/(png|jpe?g|gif|webp);)/i;
const BLOCKED_STYLE = /url\s*\(|expression|javascript:|@import|behavior|-moz-binding/i;
const BLOCKED_PROPERTY = /^(position|z-index|top|left|right|bottom)$/i;

/** A legendImage written as HTML (a swatch and label list) rather than the URL of an image or PDF. */
export function isLegendHtml(value) {
    return typeof value === 'string' && /^\s*</.test(value);
}

function cleanStyle(style) {
    return style.split(';').map(part => part.trim()).filter(part => {
        const [property = ''] = part.split(':');
        return part && !BLOCKED_STYLE.test(part) && !BLOCKED_PROPERTY.test(property.trim());
    }).join('; ');
}

function copy(node) {
    if (node.nodeType === Node.TEXT_NODE) return document.createTextNode(node.textContent);
    if (node.nodeType !== Node.ELEMENT_NODE) return null;
    const tag = node.tagName.toLowerCase();
    if (!TAGS.has(tag)) return null;
    const out = document.createElement(tag);
    [...node.attributes].forEach(({ name, value }) => {
        const key = name.toLowerCase();
        if (ATTRS.has(key)) out.setAttribute(key, value);
        else if (key === 'style') out.setAttribute('style', cleanStyle(value));
        else if ((key === 'href' && tag === 'a') || (key === 'src' && tag === 'img')) {
            if (SAFE_URL.test(value.trim())) out.setAttribute(key, value.trim());
        }
    });
    if (tag === 'a') {
        out.setAttribute('target', '_blank');
        out.setAttribute('rel', 'noopener noreferrer');
    }
    if (tag === 'img') out.setAttribute('loading', 'lazy');
    node.childNodes.forEach(child => {
        const clean = copy(child);
        if (clean) out.appendChild(clean);
    });
    return out;
}

/** The legend HTML as a div holding only plain layout, text, links and images (no scripts, handlers, or positioning). */
export function legendHtmlElement(html) {
    const root = document.createElement('div');
    root.className = 'legend-html';
    const parsed = new DOMParser().parseFromString(String(html), 'text/html');
    parsed.body.childNodes.forEach(child => {
        const clean = copy(child);
        if (clean) root.appendChild(clean);
    });
    return root;
}
