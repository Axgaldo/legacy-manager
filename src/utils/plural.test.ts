import { describe, expect, it } from 'vitest'
import { pluralCount, pluralize } from './plural'

describe('plural', () => {
  it('usa singular solo con 1', () => {
    expect(pluralize(1, 'mensualidad', 'mensualidades')).toBe('mensualidad')
    expect(pluralize(0, 'mensualidad', 'mensualidades')).toBe('mensualidades')
    expect(pluralize(2, 'mensualidad', 'mensualidades')).toBe('mensualidades')
  })

  it('compone el texto con la cantidad incluida', () => {
    expect(pluralCount(1, 'mensualidad pendiente', 'mensualidades pendientes')).toBe('1 mensualidad pendiente')
    expect(pluralCount(3, 'mensualidad pendiente', 'mensualidades pendientes')).toBe('3 mensualidades pendientes')
  })
})
