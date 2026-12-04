import type { AssetItem, Property, RecurringExpenseSchedule } from '@/types'
import { assetValue } from '@/features/collections/numismaticaUi'
import { rentAmountForMonth } from '@/features/properties/rentRates'
import { recurringMonthlyAverageForProperty } from '@/features/properties/recurringExpensesLogic'

/** Resumen patrimonial por propietario para la portada de Propietarios. */

export interface OwnerSummary {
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

export function ownerName(property: Property | AssetItem): string {
  return property.owner?.trim() || 'Gabriel'
}

export function buildOwnerSummaries(args: {
  properties: Property[]
  assets: AssetItem[]
  schedules: RecurringExpenseSchedule[]
  now?: Date
}): OwnerSummary[] {
  const now = args.now ?? new Date()
  const year = now.getFullYear()
  const month = now.getMonth() + 1

  const names = new Set<string>()
  args.properties.forEach((property) => names.add(ownerName(property)))
  args.assets.forEach((asset) => names.add(ownerName(asset)))

  return Array.from(names)
    .map((name) => {
      const properties = args.properties.filter((property) => ownerName(property) === name)
      const assets = args.assets.filter((asset) => ownerName(asset) === name)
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
        name,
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
