const generic = (target) => new Proxy(target, {
    get(t, p, r) {
        if (p in t) return t[p];
        if (typeof p === 'symbol' || p === 'then') return undefined;
        return () => r;
    }
});

const deep = () => new Proxy(function () {}, {
    get: (t, p) => (typeof p === 'symbol' || p === 'then' ? undefined : (p in t ? t[p] : deep())),
    apply: () => deep(),
    construct: () => deep()
});

const toItem = (i) => (i && typeof i === 'object' ? { label: String(i.label ?? i.value), value: i.value } : { label: String(i), value: i });

class Layers {
    constructor(wrap = (l) => l) { this.list = []; this.wrap = wrap; }
    set(i, l) { this.list[i] = this.wrap(l); }
    add(l) { this.list.push(this.wrap(l)); }
    insert(i, l) { this.list.splice(i, 0, this.wrap(l)); }
    remove(l) { this.list = this.list.filter(x => x !== l); }
    get(i) { return this.list[i]; }
    length() { return this.list.length; }
    forEach(fn) { [...this.list].forEach((l, i) => l && fn(l, i)); }
    reset(arr) { this.list = (arr || []).map(this.wrap); }
    map(fn) { return this.list.filter(Boolean).map(fn); }
}

export function createUi(ee) {
    const state = { selects: [], maps: [], panels: [], lastLabel: null };

    const Layer = (eeObject, visParams, name, shown, opacity) => generic({
        kind: 'layer', eeObject, visParams: visParams || {}, name: name || 'Layer', shown: shown !== false, opacity: opacity ?? null,
        getName() { return this.name; },
        setName(n) { this.name = n; },
        getEeObject() { return this.eeObject; },
        setEeObject(o) { this.eeObject = o; },
        getVisParams() { return this.visParams; },
        setVisParams(v) { this.visParams = v; },
        getShown() { return this.shown; },
        setShown(s) { this.shown = !!s; },
        getOpacity() { return this.opacity ?? 1; },
        setOpacity(o) { this.opacity = o; }
    });

    const Label = (value, style) => {
        const isObj = value !== null && typeof value === 'object';
        const text = isObj ? (value.value ?? '') : value;
        state.lastLabel = String(text);
        return generic({ kind: 'label', value: text, styleProps: (isObj ? value.style : style) || {},
            style() {
                return generic({
                    set: (k, v) => { if (typeof k === 'object') Object.assign(this.styleProps, k); else this.styleProps[k] = v; },
                    get: (k) => this.styleProps[k]
                });
            }
        });
    };

    const Panel = function (first, second) {
        const params = Array.isArray(first) ? { widgets: first, layout: second } : first;
        const self = generic({
            kind: 'panel',
            layout: params?.layout?.flow || 'vertical',
            children: [],
            add(w) { if (w && w.kind === 'select') w.label = state.lastLabel; this.children.push(w); return self; },
            clear() { this.children = []; return self; },
            widgets() { return new Layers(); }
        });
        (params?.widgets || []).forEach(w => self.add(w));
        state.panels.push(self);
        return self;
    };
    const flow = (dir) => ({ flow: dir === 'horizontal' ? 'horizontal' : 'vertical' });
    Panel.Layout = new Proxy({ flow, Flow: flow }, { get: (t, p) => (p in t ? t[p] : () => ({})) });

    const Select = (params = {}) => {
        const sel = generic({
            kind: 'select',
            label: state.lastLabel,
            items: (params.items || []).map(toItem),
            value: params.value ?? null,
            onChange: params.onChange || null,
            getValue() { return this.value; },
            setValue(v, trigger) {
                this.value = v;
                if (trigger !== false && this.onChange) this.onChange(v, sel);
                return sel;
            },
            onChangeSet(fn) { this.onChange = fn; },
            items_() { return this.items; }
        });
        sel.setItems = (items) => { sel.items = (items || []).map(toItem); return sel; };
        state.selects.push(sel);
        return sel;
    };

    const MapWidget = () => {
        const layers = new Layers((l) => (l && l.kind === 'layer' ? l : Layer(l, {}, 'Layer')));
        const view = { center: null, zoom: null };
        const m = generic({
            kind: 'map', layers_: layers, view,
            layers() { return layers; },
            onClick(fn) { this.clickHandlers.push(fn); return m; },
            clickHandlers: [],
            addLayer(eeObject, vis, name, shown, opacity) { layers.add(Layer(eeObject, vis, name, shown, opacity)); return m; },
            setCenter(lon, lat, zoom) { view.center = [lon, lat]; if (zoom != null) view.zoom = zoom; return m; },
            centerObject(obj, zoom) { if (zoom != null) view.zoom = zoom; view.object = obj; return m; },
            style() { return generic({ set() {}, get() {} }); }
        });
        state.maps.push(m);
        return m;
    };
    MapWidget.Layer = Layer;

    const root = generic({ clear() { return root; }, widgets() { return new Layers(); }, add() { return root; } });

    const ui = new Proxy({ Label, Panel, Select, Map: MapWidget, root, url: deep() }, {
        get: (t, p) => (p in t ? t[p] : (typeof p === 'symbol' ? undefined : deep()))
    });

    return { ui, state, Layer };
}
