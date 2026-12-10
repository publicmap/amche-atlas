import { el } from '../console/find-rows.js';

/**
 * Layer inspect mode: the layer editor (map-creator.html, opened by js/map-browser-control.js)
 * docked in the footer as one full-width row, in place of whatever the footer showed - inspect
 * mode included, which comes back as it was when the editor closes. The editor's panel is moved
 * in once and stays, since moving an iframe reloads it.
 */
export class LayerSheet {
    constructor(onChange) {
        this.onChange = onChange;
        this.el = el('div', 'layer-sheet');
        this.el.hidden = true;
    }

    get active() {
        return !this.el.hidden;
    }

    open(panel) {
        if (panel.parentNode !== this.el) this.el.replaceChildren(panel);
        if (this.active) return;
        this.el.hidden = false;
        this.onChange(this.active);
    }

    close() {
        if (!this.active) return;
        this.el.hidden = true;
        this.onChange(this.active);
    }
}
