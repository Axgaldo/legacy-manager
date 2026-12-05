import { describe, expect, it } from 'vitest'
import { isYearInRange, yearOptions } from './years'

describe('years', () => {
  it('incluye seis años atrás y seis adelante por defecto', () => {
    expect(yearOptions(2026)).toEqual([2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032])
    expect(yearOptions(2027)).toEqual([2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030, 2031, 2032, 2033])
  })

  it('incluye datos más antiguos si existen, con tope de 100 años', () => {
    const older = yearOptions(2026, 2015)
    expect(older[0]).toBe(2015)
    expect(older[older.length - 1]).toBe(2032)
    expect(yearOptions(2026, 1800)[0]).toBe(1926)
  })

  it('valida años dentro del rango de seguridad', () => {
    expect(isYearInRange(2028, 2026)).toBe(true)
    expect(isYearInRange(1930, 2026)).toBe(true)
    expect(isYearInRange(1925, 2026)).toBe(false)
    expect(isYearInRange(2033, 2026)).toBe(false)
    expect(isYearInRange(Number.NaN, 2026)).toBe(false)
  })
})
