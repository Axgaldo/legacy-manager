import { parseYearRangeText } from '@/features/collections/numismaticaMeta'
import type { AiFieldSuggestion } from './types'

/** Confianza mínima para aceptar un campo automáticamente. */
export const AI_MIN_CONFIDENCE = 0.55
const AI_HIGH_CONFIDENCE = 0.7

export interface GenericAiState {
  name: string
  brandOrAuthor: string
  year: string
  placeOfOrigin: string
  tags: string[]
  notes: string
}

export interface GenericAiResult {
  next: GenericAiState
  applied: string[]
  suggestedTags: string[]
}

export interface NumismaticaAiResult {
  next: Record<string, string>
  applied: string[]
}

const HIGH_CONFIDENCE_FIELDS = new Set(['catalog_reference', 'weight_grams', 'diameter_mm'])

export function fieldsToMap(
  fields: AiFieldSuggestion[],
  minConfidence = AI_MIN_CONFIDENCE,
): Map<string, string> {
  const map = new Map<string, { value: string; confidence: number }>()
  fields.forEach((field) => {
    const key = String(field.field ?? '').trim()
    const value = String(field.value ?? '').trim()
    const confidence = Number(field.confidence)
    if (!key || !value || !Number.isFinite(confidence) || confidence < minConfidence) return
    const previous = map.get(key)
    if (!previous || previous.confidence < confidence) map.set(key, { value, confidence })
  })
  return new Map(Array.from(map.entries()).map(([key, item]) => [key, item.value]))
}

export function parseSignedYear(value: string | undefined): number | undefined {
  const text = String(value ?? '').trim()
  if (!text) return undefined
  const normalized = text.replace(/[–—−]/g, '-').replace(/\s+/g, ' ')
  const match = normalized.match(/(-?\d{1,4})/)
  if (!match) return undefined
  const number = Number(match[1])
  if (!Number.isFinite(number)) return undefined
  const bc = /a\.?\s*c\.?/i.test(normalized)
  return bc ? -Math.abs(number) : number
}

export function applyGenericSuggestions(
  fields: AiFieldSuggestion[],
  current: GenericAiState,
): GenericAiResult {
  const map = fieldsToMap(fields)
  const next: GenericAiState = { ...current, tags: [...current.tags] }
  const applied: string[] = []

  const fill = (field: string, currentValue: string, apply: (value: string) => void) => {
    const value = map.get(field)
    if (!value || currentValue.trim()) return
    apply(value)
    applied.push(field)
  }

  fill('name', current.name, (value) => { next.name = value })
  fill('title', current.name, (value) => { if (!next.name.trim()) { next.name = value; applied.push('name') } })
  fill('brandOrAuthor', current.brandOrAuthor, (value) => { next.brandOrAuthor = value })
  if (!current.placeOfOrigin.trim() && !next.placeOfOrigin.trim()) {
    const place = map.get('placeOfOrigin') ?? map.get('country')
    if (place) {
      next.placeOfOrigin = place
      applied.push('placeOfOrigin')
    }
  }

  if (!current.year.trim()) {
    const year = parseSignedYear(map.get('year_signed') ?? map.get('year'))
    if (year !== undefined) {
      next.year = String(year)
      applied.push('year')
    }
  }

  const tags = [
    map.get('material'),
    map.get('conservationState'),
    ...(map.get('tags') ?? '').split(','),
  ]
    .map((tag) => tag?.trim())
    .filter((tag): tag is string => Boolean(tag))
    .filter((tag, index, all) => all.findIndex((item) => item.toLocaleLowerCase('es') === tag.toLocaleLowerCase('es')) === index)
    .filter((tag) => !next.tags.some((existing) => existing.toLocaleLowerCase('es') === tag.toLocaleLowerCase('es')))

  fill('notes', current.notes, (value) => { next.notes = value })

  return { next, applied, suggestedTags: tags }
}

export function applyNumismaticaSuggestions(
  fields: AiFieldSuggestion[],
  current: Record<string, string>,
  currentType: 'moneda' | 'medalla',
): NumismaticaAiResult {
  const map = fieldsToMap(fields)
  const next = { ...current }
  const applied: string[] = []

  const suggestedType = (map.get('numismatica_type') ?? '').toLocaleLowerCase('es')
  if (suggestedType === 'medalla' && currentType === 'moneda' && hasHighConfidence(fields, 'numismatica_type')) {
    next.numismatica_type = 'medalla'
    applied.push('numismatica_type')
  }

  const textFields = [
    'denomination', 'ruler', 'material', 'country', 'mint', 'mint_mark', 'era', 'empire_reign',
    'obverse_info', 'reverse_info', 'conservationState', 'medal_motive', 'medal_size_mm',
    'catalog_reference', 'weight_grams', 'diameter_mm',
  ]

  textFields.forEach((field) => {
    const value = map.get(field)
    if (!value || next[field]?.trim()) return
    if (HIGH_CONFIDENCE_FIELDS.has(field) && !hasHighConfidence(fields, field)) return
    next[field] = value
    applied.push(field)
  })

  const hasYear = next.year_mode === 'range'
    ? Boolean(next.range_start?.trim() || next.range_end?.trim())
    : Boolean(next.year_value?.trim())

  if (!hasYear) {
    const rangeText = map.get('year_range_text') ?? map.get('creation_year_range')
    const range = rangeText ? parseYearRangeText(rangeText) : {}
    if (range.start !== undefined || range.end !== undefined) {
      const isSingleYear = range.start !== undefined && range.end !== undefined && range.start === range.end
      if (isSingleYear) {
        next.year_mode = 'single'
        next.year_value = String(Math.abs(range.start!))
        next.year_era = range.start! < 0 ? 'bc' : 'ad'
        applied.push('year_value')
      } else {
        next.year_mode = 'range'
        next.range_start = range.start !== undefined ? String(Math.abs(range.start)) : ''
        next.range_end = range.end !== undefined ? String(Math.abs(range.end)) : ''
        next.range_start_era = range.start !== undefined && range.start < 0 ? 'bc' : 'ad'
        next.range_end_era = range.end !== undefined && range.end < 0 ? 'bc' : 'ad'
        next.range_legacy_text = rangeText ?? ''
        applied.push('range_start', 'range_end')
      }
    } else {
      const signed = parseSignedYear(map.get('year_signed') ?? map.get('year'))
      if (signed !== undefined) {
        next.year_mode = 'single'
        next.year_value = String(Math.abs(signed))
        next.year_era = signed < 0 ? 'bc' : 'ad'
        applied.push('year_value')
        if (next.numismatica_type === 'medalla' && !next.medal_year?.trim()) {
          next.medal_year = String(Math.abs(signed))
          applied.push('medal_year')
        }
      }
    }
  }

  return { next, applied }
}

function hasHighConfidence(fields: AiFieldSuggestion[], key: string): boolean {
  return fields.some((field) => field.field === key && Number(field.confidence) >= AI_HIGH_CONFIDENCE)
}
