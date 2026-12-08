import { describe, expect, it } from 'vitest'
import type { AssetItem } from '@/types'
import { containerLabel, inventoryNumber, locationLabel, normalizePosition } from './numismaticaUi'

function coin(overrides: Partial<AssetItem> = {}): AssetItem {
  return {
    id: 'a1',
    name: 'Denario',
    owner: 'Gabriel',
    category: 'numismatica',
    numismatica_type: 'moneda',
    photos: [],
    ...overrides,
  }
}

describe('normalizePosition', () => {
  it('quita la almohadilla y los espacios sobrantes', () => {
    expect(normalizePosition('  #12 ')).toBe('12')
    expect(normalizePosition('# 22 bis')).toBe('22 bis')
    expect(normalizePosition(undefined)).toBe('')
  })
})

describe('inventoryNumber', () => {
  it('usa el inventario y cae al número antiguo de posición', () => {
    expect(inventoryNumber(coin({ inventory_number: '78' }))).toBe('78')
    expect(inventoryNumber(coin({ case_number: '#78' }))).toBe('78')
    expect(inventoryNumber(coin({ inventory_number: '12', case_number: '#12' }))).toBe('12')
  })
})

describe('locationLabel', () => {
  it('no repite la posición cuando el antiguo case_number era el mismo dato', () => {
    expect(locationLabel(coin({ case_location: 'Estuche 1 · Bandeja 2', inventory_number: '12', case_number: '#12' })))
      .toBe('Estuche 1 · Bandeja 2')
  })

  it('conserva una posición antigua distinta del inventario', () => {
    expect(locationLabel(coin({ case_location: 'Estuche 1 · Bandeja 2', inventory_number: '12', case_number: '12 bis' })))
      .toBe('Estuche 1 · Bandeja 2 · 12 bis')
  })
})

describe('containerLabel', () => {
  it('distingue monedas de medallas y el origen de los demás bienes', () => {
    expect(containerLabel(coin({ case_location: 'Álbum 1 · Hoja 3' }))).toBe('Álbum 1 · Hoja 3')
    expect(containerLabel(coin({ numismatica_type: 'medalla', medal_location: 'Cajón 2' }))).toBe('Cajón 2')
    expect(containerLabel({ ...coin(), category: 'arte', placeOfOrigin: 'Sevilla' })).toBe('Sevilla')
  })
})
