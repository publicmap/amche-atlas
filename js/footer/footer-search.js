import { el, icon } from '../console/find-rows.js';
import { plainText } from '../console/find-browse.js';

export function matches(query, ...texts) {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    const hay = texts.flat().filter(Boolean).join(' ').toLowerCase();
    return needle.split(/\s+/).every(word => hay.includes(word));
}

export function layerMatches(layer, query) {
    return matches(query, layer.title, layer.name, layer.id, layer.tags, plainText(layer.description));
}

/**
 * The footer's search: not a tab but a filter for whatever the tabs list. It
 * sits at the start of the status bar showing the place in view; focusing it
 * opens the last section, typing narrows the maps, locations and routes
 * listed, Esc clears it and Enter carries the words to Find.
 */
export class FooterSearch {
    constructor({ onFocus, onInput }) {
        this.el = el('label', 'footer-search');
        this.input = el('input', 'footer-search-input');
        this.input.type = 'search';
        this.input.setAttribute('aria-label', 'Filter maps, locations and routes');
        this.input.autocomplete = 'off';
        this.el.append(icon('search'), this.input);
        this.input.addEventListener('focus', () => onFocus());
        this.input.addEventListener('input', () => onInput(this.input.value));
        this.input.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.clear();
                this.input.blur();
            } else if (e.key === 'Enter' && this.input.value.trim()) {
                const find = window.mapConsole;
                find?.setMode?.('find', { focus: false });
                find?.find?.setQuery?.(this.input.value.trim());
            }
        });
    }

    get value() {
        return this.input.value;
    }

    setPlace(text) {
        this.input.placeholder = text;
    }

    clear() {
        this.input.value = '';
        this.input.dispatchEvent(new Event('input'));
    }
}
