import { describe, expect, it } from 'vitest'
import {
  applyGenericSuggestions,
  applyNumismaticaSuggestions,
  fieldsToMap,
  parseSignedYear,
} from './aiFields'
import type { AiFieldSuggestion } from './types'

function field(fieldName: string, value: string, confidence = 0.9): AiFieldSuggestion {
  return { field: fieldName, value, confidence }
}

describe('aiFields', () => {
  it('descarta campos con poca confianza', () => {
    const map = fieldsToMap([field('name', 'Reloj', 0.9), field('brandOrAuthor', 'Omega', 0.2)])
    expect(map.get('name')).toBe('Reloj')
    expect(map.has('brandOrAuthor')).toBe(false)
  })

  it('parsea años a.C. y d.C.', () => {
    expect(parseSignedYear('44 a.C.')).toBe(-44)
    expect(parseSignedYear('117 d.C.')).toBe(117)
    expect(parseSignedYear('1900')).toBe(1900)
    expect(parseSignedYear('sin fecha')).toBeUndefined()
  })

  it('rellena solo campos vacíos de un bien genérico', () => {
    const result = applyGenericSuggestions(
      [
        field('name', 'Omega Seamaster'),
        field('brandOrAuthor', 'Omega'),
        field('year_signed', '1968'),
        field('material', 'Acero'),
        field('tags', 'Vintage, Acero'),
        field('notes', 'Reloj automático de buceo.'),
      ],
      {
        name: '',
        brandOrAuthor: 'Ya escrito',
        year: '',
        placeOfOrigin: '',
        tags: ['Acero'],
        notes: '',
      },
    )

    expect(result.next.name).toBe('Omega Seamaster')
    expect(result.next.brandOrAuthor).toBe('Ya escrito')
    expect(result.next.year).toBe('1968')
    expect(result.next.tags).toEqual(['Acero'])
    expect(result.next.notes).toBe('Reloj automático de buceo.')
    expect(result.suggestedTags).toEqual(['Vintage'])
    expect(result.applied).toContain('name')
    expect(result.applied).not.toContain('brandOrAuthor')
    expect(result.applied).not.toContain('tags')
  })

  it('rellena una moneda y detecta un rango de años', () => {
    const result = applyNumismaticaSuggestions(
      [
        field('numismatica_type', 'moneda'),
        field('denomination', 'Denario'),
        field('ruler', 'Adriano'),
        field('material', 'Plata'),
        field('year_range_text', '117-138 d.C.'),
      ],
      {
        numismatica_type: 'moneda',
        denomination: '',
        ruler: '',
        material: '',
        year_mode: 'single',
        year_value: '',
        range_start: '',
        range_end: '',
        range_start_era: 'ad',
        range_end_era: 'ad',
      },
      'moneda',
    )

    expect(result.next.denomination).toBe('Denario')
    expect(result.next.ruler).toBe('Adriano')
    expect(result.next.material).toBe('Plata')
    expect(result.next.year_mode).toBe('range')
    expect(result.next.range_start).toBe('117')
    expect(result.next.range_end).toBe('138')
    expect(result.applied).toContain('range_start')
    expect(result.applied).toContain('range_end')
  })

  it('no pisa campos ya rellenos y cambia a medalla si la IA lo detecta', () => {
    const result = applyNumismaticaSuggestions(
      [
        field('numismatica_type', 'medalla'),
        field('medal_motive', 'Exposición de 1929'),
        field('material', 'Bronce'),
      ],
      {
        numismatica_type: 'moneda',
        medal_motive: '',
        material: 'Plata',
      },
      'moneda',
    )

    expect(result.next.numismatica_type).toBe('medalla')
    expect(result.next.medal_motive).toBe('Exposición de 1929')
    expect(result.next.material).toBe('Plata')
  })

  it('exige más confianza para referencias y medidas', () => {
    const low = applyNumismaticaSuggestions(
      [field('catalog_reference', 'RIC 123', 0.6)],
      { catalog_reference: '', numismatica_type: 'moneda' },
      'moneda',
    )
    expect(low.next.catalog_reference).toBe('')

    const high = applyNumismaticaSuggestions(
      [field('catalog_reference', 'RIC 123', 0.95)],
      { catalog_reference: '', numismatica_type: 'moneda' },
      'moneda',
    )
    expect(high.next.catalog_reference).toBe('RIC 123')
  })
})
