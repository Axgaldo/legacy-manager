import { describe, expect, it } from 'vitest'
import type { Property } from '@/types'
import { groupProperties, isPropertyType, sortProperties } from './propertyList'

function property(overrides: Partial<Property> = {}): Property {
  return {
    id: 'p1',
    name: 'Piso',
    owner: 'Gabriel',
    type: 'apartment',
    status: 'rented',
    address: '',
    city: '',
    province: 'Sevilla',
    ...overrides,
  }
}

describe('sortProperties', () => {
  it('ordena alfabéticamente A-Z por defecto', () => {
    const sorted = sortProperties([
      property({ id: 'b', name: 'Zurbano' }),
      property({ id: 'a', name: 'Alameda' }),
      property({ id: 'c', name: 'Bécquer' }),
    ], 'name-asc')
    expect(sorted.map((item) => item.name)).toEqual(['Alameda', 'Bécquer', 'Zurbano'])
  })

  it('ordena Z-A', () => {
    const sorted = sortProperties([
      property({ id: 'a', name: 'Alameda' }),
      property({ id: 'c', name: 'Bécquer' }),
    ], 'name-desc')
    expect(sorted.map((item) => item.name)).toEqual(['Bécquer', 'Alameda'])
  })

  it('no muta el array original', () => {
    const original = [property({ name: 'B' }), property({ id: 'p2', name: 'A' })]
    sortProperties(original, 'name-asc')
    expect(original.map((item) => item.name)).toEqual(['B', 'A'])
  })

  it('ordena por prioridad de cobro y luego A-Z', () => {
    const ranks: Record<string, number> = { paid: 2, overdue: 0, pending: 1 }
    const sorted = sortProperties([
      property({ id: 'paid', name: 'Alameda', type: 'house' }),
      property({ id: 'overdue', name: 'Zurbano', type: 'garage' }),
      property({ id: 'pending', name: 'Bécquer', type: 'storage' }),
    ], 'payment-priority', (item) => ranks[item.id] ?? 3)
    expect(sorted.map((item) => item.id)).toEqual(['overdue', 'pending', 'paid'])
  })
})

describe('groupProperties', () => {
  it('agrupa por tipo en el orden canónico', () => {
    const groups = groupProperties([
      property({ id: '1', type: 'garage' }),
      property({ id: '2', type: 'apartment' }),
      property({ id: '3', type: 'house' }),
    ], 'type')
    expect(groups.map((group) => group.label)).toEqual(['Piso', 'Casa', 'Garaje'])
  })

  it('agrupa por propietario alfabéticamente', () => {
    const groups = groupProperties([
      property({ id: '1', owner: 'Gabriel' }),
      property({ id: '2', owner: 'Elena' }),
      property({ id: '3', owner: 'Gabriel' }),
    ], 'owner')
    expect(groups.map((group) => group.label)).toEqual(['Elena', 'Gabriel'])
    expect(groups.find((group) => group.label === 'Gabriel')?.items).toHaveLength(2)
  })

  it('agrupa por provincia alfabéticamente', () => {
    const groups = groupProperties([
      property({ id: '1', province: 'Sevilla' }),
      property({ id: '2', province: 'Madrid' }),
      property({ id: '3', province: 'Sevilla' }),
    ], 'province')
    expect(groups.map((group) => group.label)).toEqual(['Madrid', 'Sevilla'])
    expect(groups.find((group) => group.label === 'Sevilla')?.items).toHaveLength(2)
  })

  it('sin agrupar devuelve un único grupo', () => {
    const groups = groupProperties([property()], 'none')
    expect(groups).toHaveLength(1)
    expect(groups[0].label).toBe('')
  })

  it('agrupa por estado de cobro en el orden de prioridad', () => {
    const buckets: Record<string, string> = { paid: 'paid', other: 'other', overdue: 'overdue', pending: 'pending' }
    const groups = groupProperties(
      [
        property({ id: 'paid' }),
        property({ id: 'other' }),
        property({ id: 'overdue' }),
        property({ id: 'pending' }),
      ],
      'payment',
      undefined,
      {
        groupFor: (item) => buckets[item.id] ?? 'other',
        meta: {
          overdue: { label: 'Con retrasos', icon: '!' },
          pending: { label: 'Pendientes', icon: '·' },
          paid: { label: 'Pagados', icon: '✓' },
          other: { label: 'Sin cobro', icon: '·' },
        },
        order: ['overdue', 'pending', 'paid', 'other'],
      },
    )
    expect(groups.map((group) => group.label)).toEqual(['Con retrasos', 'Pendientes', 'Pagados', 'Sin cobro'])
    expect(groups[0].items[0].id).toBe('overdue')
  })
})

describe('isPropertyType', () => {
  it('acepta solo tipos conocidos', () => {
    expect(isPropertyType('apartment')).toBe(true)
    expect(isPropertyType('rural')).toBe(true)
    expect(isPropertyType('castillo')).toBe(false)
    expect(isPropertyType('toString')).toBe(false)
    expect(isPropertyType(null)).toBe(false)
    expect(isPropertyType('')).toBe(false)
  })
})
