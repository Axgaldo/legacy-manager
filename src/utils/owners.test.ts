import { describe, expect, it } from 'vitest'
import type { AssetItem, Owner, Property } from '@/types'
import { buildOwnerResolver, getOwnerOptions, resolveOwnerName } from './owners'

const owners: Owner[] = [
  { id: 'o1', name: 'Gabriel Galdó' },
  { id: 'o2', name: 'Elena Carter' },
]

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

function asset(overrides: Partial<AssetItem> = {}): AssetItem {
  return { id: 'a1', name: 'Moneda', owner: 'Gabriel', category: 'objetos', photos: [], ...overrides }
}

describe('owners utils', () => {
  it('la entidad manda sobre el nombre heredado', () => {
    const resolve = buildOwnerResolver(owners)
    expect(resolve('o1', 'Gabriel')).toBe('Gabriel Galdó')
    expect(resolve(undefined, 'Elena Carter')).toBe('Elena Carter')
  })

  it('usa Gabriel cuando no hay entidad ni nombre', () => {
    const resolve = buildOwnerResolver(owners)
    expect(resolve(undefined, undefined)).toBe('Gabriel')
    expect(resolve('desconocido', undefined)).toBe('Gabriel')
  })

  it('cuenta inmuebles y bienes con el nombre actual', () => {
    const options = getOwnerOptions(
      [property({ id: 'p1', ownerId: 'o1' }), property({ id: 'p2', ownerId: 'o2' })],
      [asset({ id: 'a1', ownerId: 'o1' })],
      owners,
    )
    expect(options.map((option) => [option.name, option.count])).toEqual([
      ['Gabriel Galdó', 2],
      ['Elena Carter', 1],
    ])
  })

  it('resuelve el nombre canónico de un formulario', () => {
    expect(resolveOwnerName('elena carter', owners, 'Gabriel')).toBe('Elena Carter')
    expect(resolveOwnerName('', owners, 'Gabriel')).toBe('Gabriel')
    expect(resolveOwnerName('Nuevo', owners, 'Gabriel')).toBe('Nuevo')
  })
})
