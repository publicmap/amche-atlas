export function sampleViewportPoints(features, map, {
    spacing = 60, maxFeatures = 500, previousIds = new Set(), preservePrevious = false
} = {}) {
    const canvas = map.getCanvas();
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    const cells = new Map();
    const retained = [];
    for (const feature of features) {
        if (feature.geometry?.type !== 'Point') continue;
        const point = map.project(feature.geometry.coordinates);
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y)
            || point.x < 0 || point.y < 0 || point.x >= width || point.y >= height) continue;
        const col = Math.floor(point.x / spacing);
        const row = Math.floor(point.y / spacing);
        const key = `${col},${row}`;
        const distance = (point.x - (col + 0.5) * spacing) ** 2
            + (point.y - (row + 0.5) * spacing) ** 2;
        const preferred = previousIds.has(String(feature.id));
        const candidate = { feature, distance, col, row, preferred };
        if (preservePrevious && preferred) retained.push(candidate);
        const current = cells.get(key);
        if (!current || (preferred && !current.preferred)
            || (preferred === current.preferred && distance < current.distance)) {
            cells.set(key, candidate);
        }
    }
    const points = Array.from(cells.values()).sort((a, b) => a.row - b.row || a.col - b.col);
    const priority = preservePrevious ? retained : points.filter(point => point.preferred);
    const additions = points.filter(point => !point.preferred);
    const kept = priority.slice(0, maxFeatures).map(point => point.feature);
    const remaining = maxFeatures - kept.length;
    if (additions.length <= remaining) return [...kept, ...additions.map(point => point.feature)];
    return [...kept, ...Array.from({ length: remaining }, (_, index) =>
        additions[Math.floor(index * additions.length / remaining)].feature)];
}
