import { el, icon } from '../console/find-rows.js';

/**
 * Show locations (N), after the footer's search: shows or hides the Locations row. A search turns
 * it on until the search is cleared, which puts back what it was before.
 */
export class LocationsToggle {
    constructor(onChange) {
        this.onChange = onChange;
        this._on = false;
        this._beforeSearch = null;
        this.el = el('button', 'footer-tagchip footer-locations-toggle');
        this.el.type = 'button';
        this._count = el('span', 'footer-tagchip-count');
        this.el.append(icon('geo-alt'), el('span', '', 'Show locations'), this._count);
        this.el.addEventListener('click', () => {
            this._on = !this._on;
            this._paint();
            this.onChange();
        });
        this._paint();
    }

    get on() {
        return this._on;
    }

    /** A search starting turns it on; the search cleared, it goes back to how it was. */
    searching(active) {
        if (active === (this._beforeSearch !== null)) return;
        if (active) [this._beforeSearch, this._on] = [this._on, true];
        else [this._on, this._beforeSearch] = [this._beforeSearch, null];
        this._paint();
    }

    setCount(count) {
        this._count.textContent = `(${count})`;
    }

    _paint() {
        this.el.classList.toggle('is-selected', this._on);
        this.el.setAttribute('aria-pressed', String(this._on));
        this.el.title = this._on ? 'Hide the locations row' : 'Show the locations row';
    }
}
