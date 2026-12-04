import type { AssetItem, Owner, Property, RecurringExpenseSchedule } from '@/types'
import { assetValue } from '@/features/collections/numismaticaUi'
import { rentAmountForMonth } from '@/features/properties/rentRates'
import { recurringMonthlyAverageForProperty } from '@/features/properties/recurringExpensesLogic'
import { normalizeOwnerKey } from '@/utils/owners'

/** Resumen patrimonial por propietario para la portada de Propietarios. */

export interface OwnerSummary {
  id: string
  name: string
  propertyCount: number
  rentedCount: number
  monthlyRent: number
  monthlyExpenses: number
  netMonthly: number
  propertyValue: number
  assetCount: number
  assetValue: number
  totalValue: number
}

export function buildOwnerSummaries(args: {
  owners: Owner[]
  properties: Property[]
  assets: AssetItem[]
  schedules: RecurringExpenseSchedule[]
  resolve: (ownerId?: string, legacyName?: string) => string
  now?: Date
}): OwnerSummary[] {
  const now = args.now ?? new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  // Las entidades mandan: aparecen aunque todavía no tengan inmuebles ni bienes.
  const entries = new Map<string, { id: string; name: string }>()
  args.owners.forEach((owner) => {
    entries.set(normalizeOwnerKey(owner.name), { id: owner.id, name: owner.name })
  })

  // Red de seguridad para datos aún sin migrar o con un nombre huérfano.
  const register = (ownerId: string | undefined, legacyName: string | undefined) => {
    const name = args.resolve(ownerId, legacyName)
    const key = normalizeOwnerKey(name)
    if (!entries.has(key)) {
      entries.set(key, { id: ownerId ?? `legacy:${key}`, name })
    }
    return key
  }

  const propertyKeys = new Map<string, string>()
  args.properties.forEach((property) => propertyKeys.set(property.id, register(property.ownerId, property.owner)))
  const assetKeys = new Map<string, string>()
  args.assets.forEach((asset) => assetKeys.set(asset.id, register(asset.ownerId, asset.owner)))

  return Array.from(entries.entries())
    .map(([key, entry]) => {
      const properties = args.properties.filter((property) => propertyKeys.get(property.id) === key)
      const assets = args.assets.filter((asset) => assetKeys.get(asset.id) === key)
      // Solo los alquilados generan renta; un vacío puede conservar historial.
      const monthlyRent = properties.reduce(
        (total, property) => total + (property.status === 'rented' ? rentAmountForMonth(property, year, month) : 0),
        0,
      )
      const monthlyExpenses = properties.reduce(
        (total, property) => total + recurringMonthlyAverageForProperty(args.schedules, property.id, now),
        0,
      )
      const propertyValue = properties.reduce((total, property) => total + (property.currentValue ?? 0), 0)
      const assetsValue = assets.reduce((total, asset) => total + assetValue(asset), 0)

      return {
        id: entry.id,
        name: entry.name,
        propertyCount: properties.length,
        rentedCount: properties.filter((property) => property.status === 'rented').length,
        monthlyRent,
        monthlyExpenses,
        netMonthly: monthlyRent - monthlyExpenses,
        propertyValue,
        assetCount: assets.length,
        assetValue: assetsValue,
        totalValue: propertyValue + assetsValue,
      }
    })
    .sort((a, b) => b.totalValue - a.totalValue || a.name.localeCompare(b.name, 'es'))
}
