import { el, icon } from '../console/find-rows.js';
import { plainText } from '../console/find-browse.js';
import { isCadastralSearchEnabled } from '../cadastral-search.js';

export function matches(query, ...texts) {
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    const hay = texts.flat().filter(Boolean).join(' ').toLowerCase();
    return needle.split(/\s+/).every(word => hay.includes(word));
}

export function layerMatches(layer, query) {
    return matches(query, layer.title, layer.name, layer.id, layer.tags, plainText(layer.description));
}

const SURVEY_PLACEHOLDER = 'Village and survey no., e.g. Saligao 45/2';

/**
 * The footer's search: it leads the ribbon's tag bar showing the place in view. Typing searches
 * the atlases, maps, locations and routes listed and the places found for the words
 * (js/footer/search-rows.js), Esc clears it and Enter picks the first place or plot found. For an
 * atlas with a `cadastralSearch`, Sy No. at its end switches it to searching plots by village and
 * survey number instead (js/footer/survey-search.js).
 */
export class FooterSearch {
    constructor({ onInput, onEnter }) {
        this.el = el('label', 'footer-search');
        this.input = el('input', 'footer-search-input');
        this.input.type = 'search';
        this.input.autocomplete = 'off';
        this.survey = false;
        this._place = '';
        this._mode = el('button', 'footer-search-mode', 'Sy No.');
        this._mode.type = 'button';
        this._mode.title = 'Search plots by village and survey number';
        this._mode.hidden = true;
        this._mode.addEventListener('click', (e) => {
            e.preventDefault();
            this._setSurvey(!this.survey);
            this.input.focus();
        });
        this.el.append(icon('search'), this.input, this._mode);
        this.input.addEventListener('input', () => onInput(this.input.value));
        this.input.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.clear();
                this.input.blur();
            } else if (e.key === 'Enter' && this.input.value.trim()) onEnter();
        });
        this._label();
    }

    get value() {
        return this.input.value;
    }

    _label() {
        this.input.placeholder = this.survey ? SURVEY_PLACEHOLDER : this._place;
        this.input.setAttribute('aria-label', this.survey ? 'Search plots by village and survey number' : 'Filter maps, locations and routes');
        this._mode.setAttribute('aria-pressed', String(this.survey));
        this._mode.classList.toggle('is-on', this.survey);
        this.el.classList.toggle('is-survey', this.survey);
    }

    _setSurvey(on) {
        if (on === this.survey) return;
        this.survey = on;
        this._label();
        this.input.dispatchEvent(new Event('input'));
    }

    /** Offers Sy No. only while the atlas has a `cadastralSearch`, leaving survey mode when it has none. */
    sync() {
        const enabled = isCadastralSearchEnabled();
        if (this._mode.hidden === enabled) this._mode.hidden = !enabled;
        if (!enabled) this._setSurvey(false);
    }

    setPlace(text) {
        this._place = text;
        this._label();
    }

    set(value) {
        this.input.value = value;
        this.input.dispatchEvent(new Event('input'));
        this.input.focus();
    }

    clear() {
        this.input.value = '';
        this.input.dispatchEvent(new Event('input'));
    }
}
