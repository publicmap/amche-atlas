/**
 * MapLensControl - a magnifying lens over the center of the map, toggled from
 * its button beside the scale bar (map-init.js). The lens is a second map in
 * a circle, following the main map's camera a few zoom levels closer and
 * carrying a copy of its style, so every layer on the map shows magnified
 * inside it while the map around it stays as it is. Dragging its ×factor
 * sideways changes the magnification (×2 at first). Its rim, wider the
 * stronger it is, bends the ground in, as a real lens does, to meet the map
 * around it at the frame without a seam (js/map-lens-warp.js). The grip on
 * its frame resizes it, and its focus grip, slid along the frame, sets where
 * it starts to bend (js/map-lens-resize.js). The map's markers and popups
 * show on top of it, where it shows their places (js/map-lens-markers.js).
 * The lens map exists only while the lens is on.
 *
 * The lens takes the pointer: dragging or scrolling in it moves the map
 * (keeping the magnification), and a hover or click in it is passed on to
 * the main map at the same place on the ground, so the app's own feature
 * hover and inspection answer it, finding features through the lens map
 * and showing their hover and selection in it (js/map-lens-bridge.js).
 */
import { LensBridge } from './map-lens-bridge.js';
import { LensOverlays } from './map-lens-markers.js';
import { LensWarp } from './map-lens-warp.js';
import { lensFocusGrip, lensInnerRing, lensMagnifier, lensResizeHandle, placeFocusGrip } from './map-lens-resize.js';

const STYLE_SYNC_MS = 400;
const CLICK_EASE_MS = 300;
const MIN_LEVELS = 1;
const MAX_LEVELS = 5;

export class MapLensControl {
    constructor({ levels = 1 } = {}) {
        this._levels = levels;
        this._map = null;
        this._lens = null;
        this._lensMap = null;
        this._styleTimer = null;

        this.button = document.createElement('button');
        this.button.type = 'button';
        this.button.className = 'map-scale-tool-btn';
        this.button.title = 'Magnifying lens';
        this.button.setAttribute('aria-label', 'Magnifying lens');
        this.button.setAttribute('aria-pressed', 'false');
        const icon = document.createElement('sl-icon');
        icon.name = 'zoom-in';
        this.button.append(icon);
        this.button.addEventListener('click', () => this.toggle());

        this._syncing = false;
        this._sync = this._sync.bind(this);
        this._place = this._place.bind(this);
        // A click on the map around the lens (dropping a marker there) also
        // brings that place into the lens; the lens's own replayed clicks
        // center it themselves.
        this._onMapClick = (e) => {
            if (this._forwarding) return;
            const lngLat = e.lngLat;
            setTimeout(() => this._centerOn(lngLat));
        };
        // A move the user makes on the map lets go of the clicked place.
        this._onMoveStart = (e) => {
            if (e.originalEvent) this._clicked = null;
        };
        this._onResize = () => {
            const middle = this._map.project(this._map.getCenter());
            this._anchor = { x: middle.x, y: middle.y };
            this._place();
            this._sync();
            this._holdClicked();
        };
        this._queueStyle = this._queueStyle.bind(this);
        this._onKeydown = (e) => {
            if (e.key === 'Escape' && this.isOn && !e.defaultPrevented) this.off();
        };
    }

    mount(map) {
        this._map = map;
        this._bridge = new LensBridge(map);
        return this;
    }

    get isOn() {
        return !!this._lens;
    }

    toggle() {
        if (this.isOn) this.off();
        else this.on();
    }

    on() {
        const map = this._map;
        if (!map || this.isOn || typeof mapboxgl === 'undefined') return;

        const middle = map.project(map.getCenter());
        this._anchor = { x: middle.x, y: middle.y };
        this._lens = document.createElement('div');
        this._lens.className = 'map-lens';
        const container = document.createElement('div');
        container.className = 'map-lens-map';
        const stage = document.createElement('div');
        stage.className = 'map-lens-stage';
        container.append(stage);
        this._warp = new LensWarp(stage, container, map);
        this._badge = lensMagnifier(() => this._levels, (levels) => this.setLevels(levels));
        const grip = lensResizeHandle(this._lens, () => this._maxSize(), (size) => this.setSize(size));
        this._circle = container;
        this._inner = lensInnerRing();
        this._focus = lensFocusGrip(this._lens, (flat) => this.setInner(flat));
        this._inner.hidden = !this._warp.ok;
        this._focus.hidden = !this._warp.ok;
        this._lens.append(container, this._inner, this._badge, grip, this._focus);
        if (this._size) this._applySize();
        map.getContainer().append(this._lens);
        this._warp.setFlat(this._innerFlat ?? null);
        this._warp.setMagnification(2 ** this._levels);
        this._renderInner();

        this._lensMap = new mapboxgl.Map({
            container: stage,
            style: map.getStyle(),
            ...this._camera(),
            attributionControl: false,
            doubleClickZoom: false,
            fadeDuration: 0,
            preserveDrawingBuffer: this._warp.ok
        });
        this._warp.attach(this._lensMap);
        this._lensMap.on('styleimagemissing', (e) => this._copyImage(e.id));
        this._lensMap.on('move', (e) => this._followLens(e));
        this._lensMap.on('mousemove', (e) => this._forward(['mousemove'], e));
        this._lensMap.on('click', (e) => {
            this._forward(['mousedown', 'mouseup', 'click'], e);
            this._centerOn(this._warp.toGround(e.point));
        });
        this._lensMap.on('dblclick', (e) => this._forward(['dblclick'], e));
        this._lensMap.on('contextmenu', (e) => this._forward(['contextmenu'], e));
        this._lensMap.getCanvasContainer().addEventListener('mouseleave', () => this._leave());
        this._bridge.attach(this._lensMap);
        this._lensMarkers = new LensOverlays(map, this._lens, (point) => this._warp.lift(point), (lngLat) => setTimeout(() => this._centerOn(lngLat)));

        map.on('move', this._sync);
        map.on('resize', this._onResize);
        map.on('click', this._onMapClick);
        map.on('movestart', this._onMoveStart);
        map.on('styledata', this._queueStyle);
        document.addEventListener('keydown', this._onKeydown);
        this._renderLevels();
        this._place();
        this._setActive(true);
    }

    off() {
        if (!this.isOn) return;
        const map = this._map;
        map.off('move', this._sync);
        map.off('resize', this._onResize);
        map.off('click', this._onMapClick);
        map.off('movestart', this._onMoveStart);
        cancelAnimationFrame(this._holdFrame);
        this._clicked = null;
        map.off('styledata', this._queueStyle);
        document.removeEventListener('keydown', this._onKeydown);
        clearTimeout(this._styleTimer);
        this._bridge.detach();
        this._lensMarkers?.remove();
        this._lensMarkers = null;
        this._warp.remove();
        this._lensMap?.remove();
        this._lensMap = null;
        this._lens.remove();
        this._lens = null;
        this._setActive(false);
    }

    setLevels(levels) {
        this._levels = Math.max(MIN_LEVELS, Math.min(MAX_LEVELS, levels));
        this._renderLevels();
        this._warp?.setMagnification(2 ** this._levels);
        this._renderInner();
        this._sync();
    }

    // Where the glass starts to bend, set by dragging the inner frame's grip
    // (null: by the magnification); kept for the next time the lens is on.
    setInner(flat) {
        this._innerFlat = flat;
        this._warp?.setFlat(flat);
        this._renderInner();
    }

    _renderInner() {
        if (!this._lens || !this._inner) return;
        const size = `${this._warp.flat * this._circle.clientWidth}px`;
        this._inner.style.width = size;
        this._inner.style.height = size;
        placeFocusGrip(this._focus, this._lens.offsetWidth, this._warp.flat);
    }

    // The lens's diameter, set by dragging the grip on its frame; kept for
    // the next time the lens is turned on.
    setSize(size) {
        this._size = size;
        if (!this._lens) return;
        this._applySize();
        this._renderInner();
        this._place();
        this._sync();
        this._map.triggerRepaint();
    }

    _applySize() {
        const size = Math.min(this._size, this._maxSize());
        this._lens.style.width = `${size}px`;
        this._lens.style.height = `${size}px`;
    }

    _maxSize() {
        const container = this._map.getContainer();
        return Math.min(container.clientWidth, container.clientHeight) - 16;
    }

    _renderLevels() {
        const factor = 2 ** this._levels;
        if (this._badge) this._badge.textContent = `×${factor < 10 ? factor.toFixed(1).replace(/\.0$/, '') : Math.round(factor)}`;
    }

    _setActive(on) {
        this.button.classList.toggle('is-on', on);
        this.button.setAttribute('aria-pressed', String(on));
    }

    _camera() {
        const map = this._map;
        return {
            center: map.unproject([this._anchor.x, this._anchor.y]),
            zoom: Math.min(map.getZoom() + this._levels, map.getMaxZoom()),
            bearing: map.getBearing(),
            pitch: map.getPitch()
        };
    }

    _sync() {
        if (!this._lensMap || this._syncing) return;
        this._syncing = true;
        this._lensMap.jumpTo(this._camera());
        this._syncing = false;
        this._place();
    }

    // A click in the lens brings the clicked place to the lens's middle, where
    // the marker it drops shows, also when the map is resized and panned by
    // the click's own panels just after (see _onResize).
    _centerOn(lngLat, animate = true) {
        if (!this._lensMap) return;
        if (animate) this._clicked = lngLat;
        const middle = this._map.project(this._map.getCenter());
        this._map.easeTo({
            center: lngLat,
            offset: [this._anchor.x - middle.x, this._anchor.y - middle.y],
            duration: animate ? CLICK_EASE_MS : 0,
            animate
        });
    }

    // While the map is resized (the footer growing as the clicked place is
    // inspected) the clicked place stays in the lens's middle. The footer pans
    // the map to hold its own point right after resizing it, so this waits a
    // frame to have the last word.
    _holdClicked() {
        if (!this._clicked) return;
        cancelAnimationFrame(this._holdFrame);
        this._holdFrame = requestAnimationFrame(() => {
            if (this._clicked) this._centerOn(this._clicked, false);
        });
    }

    // A drag, scroll or pinch in the lens moves the map under it.
    _followLens(e) {
        if (this._syncing) return;
        if (e?.originalEvent) this._clicked = null;
        const lens = this._lensMap;
        this._syncing = true;
        const middle = this._map.project(this._map.getCenter());
        this._map.easeTo({
            center: lens.getCenter(),
            offset: [this._anchor.x - middle.x, this._anchor.y - middle.y],
            zoom: lens.getZoom() - this._levels,
            bearing: lens.getBearing(),
            pitch: lens.getPitch(),
            duration: 0,
            animate: false
        });
        this._syncing = false;
    }

    // Replays a pointer event in the lens on the main map's canvas, at the
    // point showing the same place, and takes back the cursor it sets there.
    _forward(types, e) {
        const target = this._map.getCanvasContainer();
        const rect = target.getBoundingClientRect();
        const point = this._map.project(this._warp.toGround(e.point));
        const source = e.originalEvent || {};
        this._forwarding = true;
        types.forEach((type) => {
            target.dispatchEvent(new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                view: window,
                clientX: rect.left + point.x,
                clientY: rect.top + point.y,
                button: source.button || 0,
                buttons: type === 'mousedown' ? 1 : 0,
                shiftKey: !!source.shiftKey,
                ctrlKey: !!source.ctrlKey,
                altKey: !!source.altKey,
                metaKey: !!source.metaKey
            }));
        });
        this._forwarding = false;
        this._lensMap.getCanvasContainer().style.cursor = target.style.cursor || this._map.getCanvas().style.cursor || '';
    }

    _leave() {
        this._map.getCanvasContainer().dispatchEvent(new MouseEvent('mouseout', { bubbles: true, view: window, relatedTarget: this._lens }));
        if (this._lensMap) this._lensMap.getCanvasContainer().style.cursor = '';
    }

    // The lens sits on the map's center, moving with it when the map is
    // resized (the footer growing in inspect mode), magnifying whatever is
    // under it. It is kept inside the map.
    _place() {
        if (!this._lens) return;
        const container = this._map.getContainer();
        const radius = this._lens.offsetWidth / 2;
        const clamp = (v, max) => Math.max(radius, Math.min(v, max - radius));
        this._anchor = {
            x: clamp(this._anchor.x, container.clientWidth),
            y: clamp(this._anchor.y, container.clientHeight)
        };
        this._lens.style.left = `${this._anchor.x}px`;
        this._lens.style.top = `${this._anchor.y}px`;
        const syncing = this._syncing;
        this._syncing = true;
        this._lensMap?.resize();
        this._syncing = syncing;
    }

    _queueStyle() {
        clearTimeout(this._styleTimer);
        this._styleTimer = setTimeout(() => {
            if (!this._lensMap) return;
            try {
                this._lensMap.setStyle(this._map.getStyle(), { diff: true });
            } catch (err) {
                console.warn('[lens] style sync failed', err);
            }
        }, STYLE_SYNC_MS);
    }

    // Images the app adds at runtime (patterns, badges) are not in getStyle().
    _copyImage(id) {
        const image = this._map.style?.getImage?.(id);
        if (!image || this._lensMap.hasImage(id)) return;
        const { data, pixelRatio, sdf } = image;
        try {
            this._lensMap.addImage(id, data, { pixelRatio, sdf });
        } catch {
            /* left out of the lens */
        }
    }
}
