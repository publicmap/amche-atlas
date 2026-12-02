import ee from '@google/earthengine';

let pending = 0;
let patched = false;

function trackEvaluations() {
    if (patched) return;
    patched = true;
    const proto = ee.ComputedObject.prototype;
    const original = proto.evaluate;
    proto.evaluate = function (callback) {
        pending++;
        return original.call(this, (...args) => {
            try { callback(...args); } finally { pending--; }
        });
    };
}

const signature = (panel) => JSON.stringify(panel.children.map(c => (c.kind === 'panel' ? signature(c) : String(c.value))));

function toCell(label) {
    const weight = String(label.styleProps?.fontWeight || '');
    return { text: String(label.value ?? ''), bold: weight === 'bold' || Number(weight) >= 600, color: label.styleProps?.color || null };
}

function toBlocks(panel) {
    const blocks = [];
    for (const child of panel.children) {
        if (child.kind === 'label') {
            blocks.push({ type: 'text', ...toCell(child) });
        } else if (child.kind === 'panel') {
            const labels = child.children.filter(c => c.kind === 'label');
            if (child.layout === 'horizontal' && labels.length > 1 && labels.length === child.children.length) {
                const row = labels.map(toCell);
                const last = blocks[blocks.length - 1];
                if (last?.type === 'table') last.rows.push(row);
                else blocks.push({ type: 'table', rows: [row] });
            } else {
                blocks.push(...toBlocks(child));
            }
        }
    }
    return blocks;
}

const descendants = (panel) => panel.children.filter(c => c.kind === 'panel').flatMap(c => [c, ...descendants(c)]);

const innermostChanged = (panels, before) => {
    const changed = new Set(panels.filter(p => before.has(p) && signature(p) !== before.get(p)));
    return [...changed].filter(p => !descendants(p).some(d => changed.has(d)));
};

export async function runClick(state, lng, lat, timeoutMs = 25000) {
    trackEvaluations();
    const map = state.maps[state.maps.length - 1];
    if (!map?.clickHandlers.length) return { blocks: [], error: 'The app has no map click handler' };
    const before = new Map(state.panels.map(p => [p, signature(p)]));
    pending = 0;
    for (const handler of map.clickHandlers) handler({ lon: lng, lat });
    const start = Date.now();
    await new Promise(resolve => setTimeout(resolve, 50));
    while (pending > 0 && Date.now() - start < timeoutMs) await new Promise(resolve => setTimeout(resolve, 100));
    const blocks = innermostChanged(state.panels, before).flatMap(toBlocks);
    return { blocks, timedOut: pending > 0 };
}
