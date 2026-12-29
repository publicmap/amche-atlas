export function withRendererOverrides(config, renderer = window.amche?.RENDERER) {
    if (renderer !== 'maplibre' || !config.maplibre) return config;
    return { ...config, ...config.maplibre };
}
