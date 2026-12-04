import { describe, expect, it } from 'vitest'
import type { AssetItem, Owner, Property, RecurringExpenseSchedule } from '@/types'
import { buildOwnerResolver } from '@/utils/owners'
import { buildOwnerSummaries } from './ownerSummary'

const now = new Date('2026-11-18T10:00:00')

const owners: Owner[] = [
  { id: 'owner_gabriel', name: 'Gabriel' },
  { id: 'owner_elena', name: 'Elena' },
  { id: 'owner_ana', name: 'Ana' },
]

const resolve = buildOwnerResolver(owners)

function property(overrides: Partial<Property> = {}): Property {
  return {
    id: 'p1',
    name: 'Piso',
    owner: 'Gabriel',
    ownerId: 'owner_gabriel',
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
    ownerId: 'owner_gabriel',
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
      owners,
      properties: [
        property({ id: 'p1', owner: 'Gabriel', ownerId: 'owner_gabriel', monthlyRent: 800, currentValue: 100000 }),
        property({ id: 'p2', owner: 'Gabriel', ownerId: 'owner_gabriel', status: 'vacant', monthlyRent: 700, currentValue: 50000 }),
        property({ id: 'p3', owner: 'Elena', ownerId: 'owner_elena', monthlyRent: 600, currentValue: 80000 }),
      ],
      assets: [
        asset({ id: 'a1', owner: 'Gabriel', ownerId: 'owner_gabriel', currentValue: 1200 }),
        asset({ id: 'a2', owner: 'Elena', ownerId: 'owner_elena', currentValue: 300 }),
      ],
      schedules: [schedule({ id: 's1', propertyId: 'p1', amount: 100 })],
      resolve,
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

    // Ana no tiene datos, pero es una entidad y debe aparecer.
    expect(summaries.find((summary) => summary.name === 'Ana')?.propertyCount).toBe(0)
  })

  it('ordena por patrimonio y usa Gabriel si falta el propietario', () => {
    const summaries = buildOwnerSummaries({
      owners,
      properties: [
        property({ id: 'p1', owner: '', ownerId: undefined, currentValue: 10 }),
        property({ id: 'p2', owner: 'Ana', ownerId: 'owner_ana', currentValue: 999 }),
      ],
      assets: [],
      schedules: [],
      resolve,
      now,
    })
    expect(summaries[0].name).toBe('Ana')
    expect(summaries.find((summary) => summary.name === 'Gabriel')?.propertyCount).toBe(1)
  })

  it('usa el nombre de la entidad aunque el documento conserve el antiguo', () => {
    const renamed: Owner[] = [{ id: 'owner_gabriel', name: 'Gabriel Galdó' }]
    const renamedResolve = buildOwnerResolver(renamed)
    const summaries = buildOwnerSummaries({
      owners: renamed,
      properties: [property({ owner: 'Gabriel', ownerId: 'owner_gabriel' })],
      assets: [],
      schedules: [],
      resolve: renamedResolve,
      now,
    })
    expect(summaries.map((summary) => summary.name)).toEqual(['Gabriel Galdó'])
  })

  it('devuelve una lista vacía sin propietarios ni datos', () => {
    expect(buildOwnerSummaries({ owners: [], properties: [], assets: [], schedules: [], resolve, now })).toEqual([])
  })
})
