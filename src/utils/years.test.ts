import { describe, expect, it } from 'vitest'
import { isYearInRange, yearOptions } from './years'

describe('years', () => {
  it('incluye dos años atrás y dos adelante', () => {
    expect(yearOptions(2026)).toEqual([2024, 2025, 2026, 2027, 2028])
    expect(yearOptions(2027)).toEqual([2025, 2026, 2027, 2028, 2029])
  })

  it('valida el rango de años', () => {
    expect(isYearInRange(2028, 2026)).toBe(true)
    expect(isYearInRange(2029, 2026)).toBe(false)
    expect(isYearInRange(2023, 2026)).toBe(false)
    expect(isYearInRange(Number.NaN, 2026)).toBe(false)
  })
})
