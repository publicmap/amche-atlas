import { describe, it, expect } from 'vitest'
import {
    parseSurveyQuery,
    normalizeSurveySegment,
    scoreSurveyMatch,
    villageEntryKey,
    parseVillageEntryKey,
    filterVillageList,
    isValidPlotCoord,
    formatSurveyLabel,
    sortSurveyOptionLabels,
    compareSurveyNumbers,
    collectSurveyNumbers,
    selectPlotsForSurvey,
    filterSurveyNumbers,
    pickedSurveyFromQuery,
} from '../cadastral-search.js'

describe('parseSurveyQuery', () => {
    it('parses survey-only input', () => {
        expect(parseSurveyQuery('1')).toEqual({
            surveyPrefix: '1',
            subdivPrefix: null,
            hasSubdiv: false,
        })
    })

    it('parses survey with trailing slash', () => {
        expect(parseSurveyQuery('1/')).toEqual({
            surveyPrefix: '1',
            subdivPrefix: '',
            hasSubdiv: true,
        })
    })

    it('parses survey and subdiv', () => {
        expect(parseSurveyQuery('1/1')).toEqual({
            surveyPrefix: '1',
            subdivPrefix: '1',
            hasSubdiv: true,
        })
    })

    it('normalises separators within segments', () => {
        expect(parseSurveyQuery('1/2-A')).toEqual({
            surveyPrefix: '1',
            subdivPrefix: '2a',
            hasSubdiv: true,
        })
        expect(parseSurveyQuery('1 2-A')).toEqual({
            surveyPrefix: '12a',
            subdivPrefix: null,
            hasSubdiv: false,
        })
    })
})

describe('scoreSurveyMatch', () => {
    it('ranks survey 1 above 101 for query "1"', () => {
        const parsed = parseSurveyQuery('1')
        const scoreExact = scoreSurveyMatch({ survey: '1', subdiv: '1' }, parsed)
        const scoreHundredOne = scoreSurveyMatch({ survey: '101', subdiv: '3' }, parsed)

        expect(scoreExact).toBeGreaterThan(scoreHundredOne)
    })

    it('ranks survey 1 above 101 for query "1/"', () => {
        const parsed = parseSurveyQuery('1/')
        const scoreExact = scoreSurveyMatch({ survey: '1', subdiv: '1' }, parsed)
        const scoreHundredOne = scoreSurveyMatch({ survey: '101', subdiv: '3' }, parsed)

        expect(scoreExact).toBeGreaterThan(scoreHundredOne)
    })

    it('ranks 1/1 above 1/11 for query "1/1"', () => {
        const parsed = parseSurveyQuery('1/1')
        const scoreExact = scoreSurveyMatch({ survey: '1', subdiv: '1' }, parsed)
        const scoreEleven = scoreSurveyMatch({ survey: '1', subdiv: '11' }, parsed)

        expect(scoreExact).toBeGreaterThan(scoreEleven)
    })

    it('matches equivalent normalisation', () => {
        const parsed = parseSurveyQuery('1/2-A')
        expect(scoreSurveyMatch({ survey: '1', subdiv: '2-A' }, parsed)).not.toBeNull()
        expect(scoreSurveyMatch({ survey: '1', subdiv: '2A' }, parsed)).not.toBeNull()
    })

    it('rejects non-matching survey prefix', () => {
        const parsed = parseSurveyQuery('2')
        expect(scoreSurveyMatch({ survey: '1', subdiv: '1' }, parsed)).toBeNull()
    })
})

describe('villageEntryKey', () => {
    it('round-trips village and taluka', () => {
        const key = villageEntryKey({ village: 'Verlem', taluka: 'SANGUEM' })
        expect(parseVillageEntryKey(key)).toEqual({ village: 'Verlem', taluka: 'SANGUEM' })
    })
})

describe('normalizeSurveySegment', () => {
    it('strips non-alphanumeric characters', () => {
        expect(normalizeSurveySegment('2-A')).toBe('2a')
        expect(normalizeSurveySegment('')).toBe('')
    })
})

describe('isValidPlotCoord', () => {
    it('accepts coordinates within Goa bounds', () => {
        expect(isValidPlotCoord(73.964, 15.253)).toBe(true)
    })

    it('rejects null and out-of-state outliers', () => {
        expect(isValidPlotCoord(null, 15.253)).toBe(false)
        expect(isValidPlotCoord(73.964, null)).toBe(false)
        expect(isValidPlotCoord(145.21, -1.52)).toBe(false)
        expect(isValidPlotCoord(76.5, 15.137)).toBe(false)
    })
})

describe('formatSurveyLabel', () => {
    it('formats survey with and without subdiv', () => {
        expect(formatSurveyLabel({ survey: '1', subdiv: '2-A' })).toBe('1/2-A')
        expect(formatSurveyLabel({ survey: '42', subdiv: '' })).toBe('42')
    })
})

describe('sortSurveyOptionLabels', () => {
    it('orders shorter survey numbers before longer prefix matches', () => {
        const sorted = ['101/3', '1/1', '1/11'].sort(sortSurveyOptionLabels)
        expect(sorted).toEqual(['1/1', '1/11', '101/3'])
    })
})

describe('filterVillageList', () => {
    const villages = [
        { village: 'Verlem', taluka: 'SANGUEM' },
        { village: 'Verna', taluka: 'SALCETE' },
        { village: 'Panaji', taluka: 'TISWADI' },
    ]

    it('returns all villages sorted when query is empty', () => {
        expect(filterVillageList(villages, '')).toEqual([
            { village: 'Panaji', taluka: 'TISWADI' },
            { village: 'Verlem', taluka: 'SANGUEM' },
            { village: 'Verna', taluka: 'SALCETE' },
        ])
    })

    it('filters by prefix', () => {
        expect(filterVillageList(villages, 'Ver')).toEqual([
            { village: 'Verlem', taluka: 'SANGUEM' },
            { village: 'Verna', taluka: 'SALCETE' },
        ])
    })

    it('tolerates typos via levenshtein', () => {
        expect(filterVillageList(villages, 'verlam')).toEqual([
            { village: 'Verlem', taluka: 'SANGUEM' },
            { village: 'Verna', taluka: 'SALCETE' },
        ])
    })
})

describe('survey number dropdown helpers', () => {
    const plot = (survey, subdiv, taluka = 'BARDEZ', lon = 73.86) => (
        { village: 'Aldona', taluka, survey, subdiv, lon, lat: 15.59 }
    )
    const rows = [
        plot('10', '1'),
        plot('2', '1'),
        plot('2', '10'),
        plot('2', '2'),
        plot('100', ''),
        plot('2A', '1'),
        plot('7', '1', 'TISWADI'),
        plot('9', '1', 'BARDEZ', null),
    ]

    it('sorts survey numbers numerically', () => {
        expect(['10', '2', '100', '2A', '1'].sort(compareSurveyNumbers))
            .toEqual(['1', '2', '2A', '10', '100'])
    })

    it('lists distinct survey numbers for one village and taluka', () => {
        expect(collectSurveyNumbers(rows, 'Aldona', 'BARDEZ')).toEqual(['2', '2A', '10', '100'])
    })

    it('selects only plots of the exact survey number, ordered by subdivision', () => {
        const picked = selectPlotsForSurvey(rows, 'Aldona', 'BARDEZ', '2')
        expect(picked.map(formatSurveyLabel)).toEqual(['2/1', '2/2', '2/10'])
    })

    it('filters survey numbers by typed prefix', () => {
        const numbers = ['1', '2', '2A', '12', '21']
        expect(filterSurveyNumbers(numbers, '')).toEqual(numbers)
        expect(filterSurveyNumbers(numbers, '2')).toEqual(['2', '2A', '21'])
        expect(filterSurveyNumbers(numbers, '2-a')).toEqual(['2A'])
    })

    it('treats a trailing slash as a complete survey number', () => {
        expect(pickedSurveyFromQuery('12/')).toBe('12')
        expect(pickedSurveyFromQuery('12/3')).toBeNull()
        expect(pickedSurveyFromQuery('12')).toBeNull()
    })
})
