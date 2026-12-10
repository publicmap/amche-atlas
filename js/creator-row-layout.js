/**
 * The layer editor docked in the map footer (?layout=row, js/footer/layer-sheet.js): one
 * full-width row of columns, each scrolling on its own - the layer (header, live tools, sharing
 * and JSON), the feature it was opened on, then each step (data source, filter, features, style).
 */
const COLUMNS = [
    ['layer', ['layer-header', 'layer-actions', 'layer-options', 'config-panel']],
    ['feature', ['feature-card']]
];

export function applyRowLayout() {
    if (new URLSearchParams(window.location.search).get('layout') !== 'row') return false;
    document.body.classList.add('layout-row');
    document.getElementById('nav-bar')?.parentElement?.classList.remove('max-w-[720px]');
    const body = document.getElementById('page-body');
    const steps = document.getElementById('edit-tab');
    if (!body) return false;
    COLUMNS.forEach(([name, ids]) => {
        const column = document.createElement('div');
        column.className = `row-col row-col-${name}`;
        column.append(...ids.map(id => document.getElementById(id)).filter(Boolean));
        body.insertBefore(column, steps);
    });
    return true;
}
