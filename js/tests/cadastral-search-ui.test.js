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
        listSurveyNumbersForVillage: async (villageName, taluka) => (
            villageName === 'Aldona' && taluka === 'Tiswadi' ? ['3', '12'] : []
        ),
        queryPlotsForSurvey: async (villageName, taluka, survey) => plots
            .filter(plot => plot.village === villageName && plot.taluka === taluka && plot.survey === survey)
            .map(plot => ({
                type: 'Feature',
                properties: { name: `exact ${actual.formatCadastralLabel(plot)}` },
            })),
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
    ui.pickerSearch = { value: '' }
    ui.pickerDrawer = { open: true }
    ui.searchControl = { _escapeHtml: (text) => String(text) }
    return ui
}

describe('CadastralSearchUI survey picker', () => {
    it('lists plots for the selected village and taluka', async () => {
        const ui = pickerFor({ village: 'Aldona', taluka: 'Tiswadi' })

        ui._updateSurveyPicker('12/1')

        await vi.waitFor(() => {
            expect(ui.pickerList.textContent).toContain('Aldona — Survey 12/1 — Tiswadi')
        })
        expect(ui.pickerList.textContent).not.toContain('Bardez')
    })

    it('shows the village survey numbers when nothing is typed', async () => {
        const ui = pickerFor({ village: 'Aldona', taluka: 'Tiswadi' })

        ui._updateSurveyPicker('')

        await vi.waitFor(() => {
            expect(ui.pickerList.querySelectorAll('.cadastral-survey-chip')).toHaveLength(2)
        })
        expect(ui.pickerList.textContent).toContain('2 survey numbers in Aldona')
    })

    it('lists the plots of a survey number picked from the list', async () => {
        const ui = pickerFor({ village: 'Aldona', taluka: 'Tiswadi' })
        ui._updateSurveyPicker('')
        await vi.waitFor(() => {
            expect(ui.pickerList.querySelectorAll('.cadastral-survey-chip')).toHaveLength(2)
        })

        ui.pickerList.querySelectorAll('.cadastral-survey-chip')[1].click()

        expect(ui.pickerSearch.value).toBe('12/')
        await vi.waitFor(() => {
            expect(ui.pickerList.textContent).toContain('exact Aldona — Survey 12/1 — Tiswadi')
        })
    })

    it('filters the survey number list as you type', async () => {
        const ui = pickerFor({ village: 'Aldona', taluka: 'Tiswadi' })

        ui._updateSurveyPicker('1')

        await vi.waitFor(() => {
            expect(ui.pickerList.textContent).toContain('1 survey number starting with “1”')
        })
        const chips = [...ui.pickerList.querySelectorAll('.cadastral-survey-chip')]
        expect(chips.map(chip => chip.textContent)).toEqual(['12'])
    })
})
