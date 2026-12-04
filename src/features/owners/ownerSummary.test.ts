import { describe, expect, it } from 'vitest'
import type { AssetItem, Property, RecurringExpenseSchedule } from '@/types'
import { buildOwnerSummaries } from './ownerSummary'

const now = new Date('2026-11-18T10:00:00')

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
    monthlyRent: 800,
    currentValue: 100000,
    ...overrides,
  }
}

function asset(overrides: Partial<AssetItem> = {}): AssetItem {
  return {
    id: 'a1',
    name: 'Moneda',
    owner: 'Gabriel',
    category: 'objetos',
    photos: [],
    ...overrides,
  }
}

function schedule(overrides: Partial<RecurringExpenseSchedule> = {}): RecurringExpenseSchedule {
  return {
    id: 's1',
    propertyId: 'p1',
    category: 'comunidad',
    description: 'Comunidad',
    amount: 100,
    startDate: '2026-01-01',
    intervalMonths: 1,
    requiresInvoice: false,
    chargeToTenant: false,
    isDeductible: true,
    isActive: true,
    ...overrides,
  }
}

describe('buildOwnerSummaries', () => {
  it('suma inmuebles, bienes y gastos por propietario', () => {
    const summaries = buildOwnerSummaries({
      properties: [
        property({ id: 'p1', owner: 'Gabriel', monthlyRent: 800, currentValue: 100000 }),
        property({ id: 'p2', owner: 'Gabriel', status: 'vacant', monthlyRent: 700, currentValue: 50000 }),
        property({ id: 'p3', owner: 'Elena', monthlyRent: 600, currentValue: 80000 }),
      ],
      assets: [
        asset({ id: 'a1', owner: 'Gabriel', currentValue: 1200 }),
        asset({ id: 'a2', owner: 'Elena', currentValue: 300 }),
      ],
      schedules: [schedule({ id: 's1', propertyId: 'p1', amount: 100 })],
      now,
    })

    const gabriel = summaries.find((summary) => summary.name === 'Gabriel')!
    expect(gabriel.propertyCount).toBe(2)
    expect(gabriel.rentedCount).toBe(1)
    expect(gabriel.monthlyRent).toBe(800)
    expect(gabriel.monthlyExpenses).toBe(100)
    expect(gabriel.netMonthly).toBe(700)
    expect(gabriel.propertyValue).toBe(150000)
    expect(gabriel.assetCount).toBe(1)
    expect(gabriel.assetValue).toBe(1200)
    expect(gabriel.totalValue).toBe(151200)

    const elena = summaries.find((summary) => summary.name === 'Elena')!
    expect(elena.propertyCount).toBe(1)
    expect(elena.netMonthly).toBe(600)
    expect(elena.totalValue).toBe(80300)
  })

  it('ordena por patrimonio y usa Gabriel si falta el propietario', () => {
    const summaries = buildOwnerSummaries({
      properties: [
        property({ id: 'p1', owner: '', currentValue: 10 }),
        property({ id: 'p2', owner: 'Ana', currentValue: 999 }),
      ],
      assets: [],
      schedules: [],
      now,
    })
    expect(summaries[0].name).toBe('Ana')
    expect(summaries.find((summary) => summary.name === 'Gabriel')?.propertyCount).toBe(1)
  })

  it('devuelve una lista vacía sin datos', () => {
    expect(buildOwnerSummaries({ properties: [], assets: [], schedules: [], now })).toEqual([])
  })
})
