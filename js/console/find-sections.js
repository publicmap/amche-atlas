/**
 * Find's section tabs (js/console/find-panel.js), icons side by side under the
 * search field, each with how many it holds: Places while searching, Locations,
 * Routes, then one for each atlas that has maps in the list - the index atlas
 * first, the rest in the order their maps are placed on the map. A tab scrolls
 * the list to its section (the current atlas's is the one open), and the tab of
 * the section in view follows the scroll.
 */
import { el, icon } from './find-rows.js';

export class FindSections {
    constructor({ onOpen }) {
        this._onOpen = onOpen;
        this._tabs = new Map();
        this.el = null;
    }

    mount() {
        this.el = el('div', 'console-tabs');
        this.el.setAttribute('role', 'tablist');
        return this.el;
    }

    _tab(item) {
        const tab = el('button', 'console-tab');
        tab.type = 'button';
        tab.dataset.view = item.id;
        tab.setAttribute('role', 'tab');
        const glyph = item.image ? el('img', 'console-tab-image') : icon(item.icon || 'map');
        if (item.image) {
            glyph.src = item.image;
            glyph.alt = '';
        }
        const count = el('span', 'console-tab-count');
        tab.append(glyph, count);
        tab.addEventListener('click', () => this._onOpen(item.id));
        return { tab, count };
    }

    /**
     * @param {Array<{id: string, label: string, icon?: string, image?: string, count: number}>} items - the tabs, in order
     * @param {string} open - the section in view
     * @param {boolean} matching - counts are query matches
     */
    sync(items, open, matching = false) {
        const ids = items.map(item => item.id).join('|');
        if (ids !== this._ids) {
            this._ids = ids;
            this._tabs = new Map(items.map(item => [item.id, this._tab(item)]));
            this.el.replaceChildren(...[...this._tabs.values()].map(({ tab }) => tab));
        }
        items.forEach(({ id, label, count: value }) => {
            const { tab, count } = this._tabs.get(id);
            count.textContent = String(value);
            count.classList.toggle('is-result', matching);
            tab.title = matching ? `${label}: ${value} matching` : `${label}: ${value}`;
            tab.setAttribute('aria-label', tab.title);
        });
        this.el.hidden = items.length < 2;
        this.setActive(open);
    }

    setActive(open) {
        this._tabs.forEach(({ tab }, id) => {
            tab.classList.toggle('active', id === open);
            tab.setAttribute('aria-selected', String(id === open));
        });
        const active = this._tabs.get(open)?.tab;
        if (active && this.el.scrollWidth > this.el.clientWidth) {
            const bar = this.el.getBoundingClientRect();
            const box = active.getBoundingClientRect();
            if (box.left < bar.left) this.el.scrollLeft += box.left - bar.left;
            else if (box.right > bar.right) this.el.scrollLeft += box.right - bar.right;
        }
    }
}
