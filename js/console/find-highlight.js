/**
 * Marks the words of Find's query inside the results already drawn, so a row
 * shows why it matched; `snippet` gives a description's text around a match.
 */
const TARGETS = '.console-row-title, .console-row-meta, .console-result-badge, .route-card-head, .route-stop, .console-section-title';

export function queryWords(query) {
    return [...new Set(String(query || '').toLowerCase().split(/\s+/).filter(word => word.length > 0))];
}

function matcher(words) {
    if (!words.length) return null;
    const pattern = words.map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length).join('|');
    return new RegExp(`(${pattern})`, 'gi');
}

/** The text around the first match, trimmed to whole words with ellipses; '' when nothing matches. */
export function snippet(text, query, radius = 48) {
    const regex = matcher(queryWords(query));
    const plain = String(text || '');
    const found = regex && plain.search(regex);
    if (found === null || found === undefined || found < 0) return '';
    const start = Math.max(0, found - radius);
    const end = Math.min(plain.length, found + radius);
    const cut = plain.slice(start, end).replace(/^\S*\s/, start ? '' : '$&').replace(/\s\S*$/, end < plain.length ? '' : '$&');
    return `${start ? '…' : ''}${cut.trim()}${end < plain.length ? '…' : ''}`;
}

export function highlightMatches(root, query) {
    const regex = matcher(queryWords(query));
    if (!root || !regex) return;
    root.querySelectorAll(TARGETS).forEach(target => {
        const walker = document.createTreeWalker(target, NodeFilter.SHOW_TEXT);
        const nodes = [];
        while (walker.nextNode()) nodes.push(walker.currentNode);
        nodes.forEach(node => {
            if (node.parentElement.closest('mark.console-hit')) return;
            const parts = node.textContent.split(regex);
            if (parts.length < 2) return;
            const frag = document.createDocumentFragment();
            parts.forEach((part, i) => {
                if (!part) return;
                if (i % 2 === 1) {
                    const mark = document.createElement('mark');
                    mark.className = 'console-hit';
                    mark.textContent = part;
                    frag.appendChild(mark);
                } else frag.append(part);
            });
            node.replaceWith(frag);
        });
    });
}
