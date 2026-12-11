// @vitest-environment jsdom

import { describe, it, expect, vi } from 'vitest'

// The real query reads a remote parquet file. Keep survey parsing and the
// label format, and answer from two villages that share a name.
vi.mock('../cadastral-search.js', async (importOriginal) => {
    const actual = await importOriginal()
    const plots = [
        { village: 'Aldona', taluka: 'Bardez', survey: '12', subdiv: '1' },
        { village: 'Aldona', taluka: 'Tiswadi', survey: '12', subdiv: '1' },
    ]
    return {
        ...actual,
        queryCadastralPlotsByVillage: async (villageName, taluka, surveyRaw, limit = 5) => {
            const { surveyPrefix } = actual.parseSurveyQuery(surveyRaw)
            return plots
                .filter(plot => (
                    plot.village === villageName
                    && plot.taluka === taluka
                    && plot.survey.startsWith(surveyPrefix)
                ))
                .slice(0, limit)
                .map(plot => ({
                    type: 'Feature',
                    properties: { name: actual.formatCadastralLabel(plot) },
                }))
        },
    }
})

const { CadastralSearchUI } = await import('../cadastral-search-ui.js')

function pickerFor(village) {
    const ui = Object.create(CadastralSearchUI.prototype)
    ui.selectedVillage = village
    ui._pickerMode = 'survey'
    ui.pickerList = document.createElement('div')
    ui.searchControl = { _escapeHtml: (text) => String(text) }
    return ui
}

describe('CadastralSearchUI survey picker', () => {
    it('lists plots for the selected village and taluka', async () => {
        const ui = pickerFor({ village: 'Aldona', taluka: 'Tiswadi' })

        ui._updateSurveyPicker('12')

        await vi.waitFor(() => {
            expect(ui.pickerList.textContent).toContain('Aldona — Survey 12/1 — Tiswadi')
        })
        expect(ui.pickerList.textContent).not.toContain('Bardez')
    })
})
