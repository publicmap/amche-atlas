import { renderLegendGroups } from './export-legend.js';

const REFRESH_EVENTS = ['layersInitialized', 'layer-toggled', 'urlUpdated'];

function button(className, iconName, title) {
    const node = document.createElement('button');
    node.type = 'button';
    node.className = className;
    node.title = title;
    node.setAttribute('aria-label', title);
    const glyph = document.createElement('sl-icon');
    glyph.name = iconName;
    node.appendChild(glyph);
    return node;
}

export class LegendControl {
    onAdd(map) {
        this._map = map;
        this._container = document.createElement('div');
        this._container.className = 'map-scale-tool-card';
        this._trigger = button('map-scale-tool-btn', 'list-ul', 'Legend');
        this._trigger.addEventListener('click', () => this.toggle());
        this._container.appendChild(this._trigger);
        this._createPanel();
        this._onChange = () => this._scheduleRender();
        REFRESH_EVENTS.forEach(type => window.addEventListener(type, this._onChange));
        return this._container;
    }

    onRemove() {
        REFRESH_EVENTS.forEach(type => window.removeEventListener(type, this._onChange));
        clearTimeout(this._timer);
        this._panel?.remove();
        this._container?.remove();
        this._map = null;
    }

    get isOpen() {
        return this._panel.classList.contains('legend-panel--open');
    }

    toggle() {
        if (this.isOpen) this.close();
        else this.open();
    }

    open() {
        this._panel.classList.add('legend-panel--open');
        this._trigger.classList.add('active');
        this._trigger.setAttribute('aria-expanded', 'true');
        this._anchor();
        this._render();
    }

    close() {
        this._panel.classList.remove('legend-panel--open');
        this._trigger.classList.remove('active');
        this._trigger.setAttribute('aria-expanded', 'false');
    }

    _anchor() {
        const box = this._map.getContainer().getBoundingClientRect();
        const row = (this._container.closest('.map-scale-control') || this._container).getBoundingClientRect();
        const bottom = Math.max(0, box.bottom - row.top + 8);
        this._panel.style.bottom = `${Math.round(bottom)}px`;
        this._panel.style.maxHeight = `${Math.max(160, Math.round(box.height - bottom - 72))}px`;
    }

    _createPanel() {
        this._panel = document.createElement('div');
        this._panel.className = 'legend-panel';
        this._panel.setAttribute('role', 'dialog');
        this._panel.setAttribute('aria-label', 'Legend');

        const header = document.createElement('div');
        header.className = 'legend-panel-header';
        const heading = document.createElement('span');
        heading.className = 'legend-panel-title';
        heading.textContent = 'Legend';
        const closeButton = button('legend-panel-close', 'x-lg', 'Close legend');
        closeButton.addEventListener('click', () => this.close());
        header.append(heading, closeButton);

        this._body = document.createElement('div');
        this._body.className = 'legend-panel-body';
        this._panel.append(header, this._body);
        ['wheel', 'mousedown', 'touchstart', 'dblclick'].forEach(type =>
            this._panel.addEventListener(type, e => e.stopPropagation()));
        this._map.getContainer().appendChild(this._panel);
    }

    _scheduleRender() {
        if (!this.isOpen) return;
        this._anchor();
        clearTimeout(this._timer);
        this._timer = setTimeout(() => this._render(), 150);
    }

    async _render() {
        const ticket = (this._ticket || 0) + 1;
        this._ticket = ticket;
        const groups = await renderLegendGroups(document, { map: this._map });
        if (ticket !== this._ticket || !this._map) return;
        this._body.replaceChildren();
        if (!groups.length) {
            const empty = document.createElement('div');
            empty.className = 'legend-panel-empty';
            empty.textContent = 'No maps are on.';
            this._body.appendChild(empty);
            return;
        }
        groups.forEach(({ content }) => {
            content.classList.add('legend-panel-group');
            this._body.appendChild(content);
        });
    }
}
