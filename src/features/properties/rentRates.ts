import { Property, RentRate } from '@/types'

export function rentAmountForMonth(property: Property, year: number, month: number): number {
  const period = `${year}-${String(month).padStart(2, '0')}`
  if (property.rentStartMonth && period < property.rentStartMonth) return 0
  const rates = [...(property.rentHistory ?? [])]
    .filter((rate) => /^\d{4}-\d{2}$/.test(rate.effectiveFrom) && Number.isFinite(rate.amount))
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
  const matchingRates = rates.filter((rate) => rate.effectiveFrom <= period)
  const applicable = matchingRates[matchingRates.length - 1]
  if (applicable) return applicable.amount
  // A rate history can predate the current month but lack an explicit baseline.
  // Use its first known rate for older months instead of a mutable monthlyRent
  // fallback, which may now contain a later increase.
  if (property.monthlyRent === undefined) return 0
  return rates[0]?.amount ?? property.monthlyRent
}

/**
 * Un inmueble vinculado a otro no tiene alquiler propio: su renta se gestiona
 * en el inmueble principal. El vínculo solo se guarda cuando la renta actual
 * es 0, así que esta comprobación evita generar cobros, atrasos y facturas
 * duplicadas en garajes, trasteros o partes del inmueble principal.
 */
export function isLinkedWithoutRent(property: Property, reference: Date = new Date()): boolean {
  if (!property.linkedPropertyId) return false
  return rentAmountForMonth(property, reference.getFullYear(), reference.getMonth() + 1) === 0
}

export function isRentApplicableForMonth(property: Property, year: number, month: number): boolean {
  // El alquiler de un inmueble asociado vive en el principal: no aplica aquí
  // aunque tenga rentStartMonth o cobros antiguos registrados.
  if (isLinkedWithoutRent(property)) return false
  if (!property.rentStartMonth) return true
  return `${year}-${String(month).padStart(2, '0')}` >= property.rentStartMonth
}

/**
 * Mes en el que se aplicó un cambio de renta. El primer tramo del historial es
 * la renta inicial (o la base heredada), no un cambio; por eso solo se marcan
 * los tramos posteriores.
 */
export function isRentChangeMonth(property: Property, year: number, month: number): boolean {
  const period = `${year}-${String(month).padStart(2, '0')}`
  const rates = normalizeRentHistory(property.rentHistory ?? [])
  if (rates.length < 2) return false
  return rates.slice(1).some((rate) => rate.effectiveFrom === period)
}

export function normalizeRentHistory(rates: RentRate[]): RentRate[] {
  const byMonth = new Map<string, RentRate>()
  rates.forEach((rate) => {
    if (rate.effectiveFrom && Number.isFinite(rate.amount)) byMonth.set(rate.effectiveFrom, rate)
  })
  return Array.from(byMonth.values()).sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom))
}
