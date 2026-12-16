/**
 * ============================================================================
 * World Atlas - Layer data functions and inspection handlers
 * ============================================================================
 *
 * See layer-handlers.template.js for handler documentation and
 * docs/API.md ("js" layer type) for data function documentation.
 * ============================================================================
 */

import { wikipedia, renderWikipediaSummary } from './world-wikipedia.js';

export { renderWikidataItem } from './world-wikipedia.js';

export const dataFunctions = { wikipedia };

export const handlers = {

    /**
     * Wikipedia article summary
     * Renders the summary, categories and Wikidata button
     * (see world-wikipedia.js).
     *
     * Used for: Wikipedia Articles layer (id: "wikipedia")
     * Properties needed: title
     */
    wikipediaSummary: ({ feature }) => renderWikipediaSummary(feature.properties.title),

};
