import { atlasLayers, isLayerActive, setLayerActive } from '../console/find-browse.js';
import { eyeButton, setEyeState } from '../console/find-rows.js';

const keyOf = (layer) => layer._prefixedId || layer.id;
const hidden = new Map();

/** The atlas's maps the checkbox acts on: all but its basemaps and the locations layer. */
function overlays(atlas) {
    return atlasLayers(atlas).filter(layer => layer.id !== 'locations' && ![].concat(layer.tags || []).includes('basemap'));
}

/**
 * The checkbox leading an atlas's ribbon: checked while any of its maps (but its basemaps) is on,
 * unchecking it hides them all at once. Checking it again shows the ones it hid, or with none
 * hidden, the maps the atlas opens with.
 */
export function atlasToggle(atlas) {
    const layers = overlays(atlas);
    const on = layers.filter(layer => isLayerActive(layer));
    const back = hidden.get(atlas)?.map(key => layers.find(layer => keyOf(layer) === key)).filter(Boolean) || [];
    const restore = back.length ? back : layers.filter(layer => layer.initiallyChecked);
    const button = eyeButton(on.length ? 'on' : 'off', () => {
        if (on.length) {
            hidden.set(atlas, on.map(keyOf));
            on.forEach(layer => setLayerActive(layer, false));
        } else {
            hidden.delete(atlas);
            restore.forEach(layer => setLayerActive(layer, true));
        }
    }, '');
    const title = on.length
        ? `Hide all ${on.length} map${on.length === 1 ? '' : 's'} on from this atlas`
        : restore.length ? `Show ${restore.length} map${restore.length === 1 ? '' : 's'} again` : 'No maps to show';
    setEyeState(button, on.length ? 'on' : 'off', title);
    button.disabled = !on.length && !restore.length;
    button.classList.add('footer-atlas-toggle');
    return button;
}
