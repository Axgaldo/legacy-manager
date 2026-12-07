import type { Property, RentPayment } from '@/types'
import { isLinkedWithoutRent, isRentApplicableForMonth, rentAmountForMonth } from './rentRates'

/** Filtros de cobro disponibles en el listado de inmuebles. */
export type PropertyPaymentFilter = 'all' | 'overdue' | 'pending' | 'paid'

/** Grupos de la agrupación por estado de cobro, en orden de prioridad. */
export type PropertyPaymentGroup = 'overdue' | 'pending' | 'paid' | 'other'

export interface PropertyPaymentStatus {
  /** Cobrado en el mes consultado. */
  collected: number
  /** Renta esperada en el mes consultado. */
  currentDue: number
  /** Cantidad que falta por cobrar en el mes consultado. */
  currentPending: number
  currentPaid: boolean
  currentApplicable: boolean
  arrearsCount: number
  arrearsAmount: number
}

export const PAYMENT_GROUP_ORDER: PropertyPaymentGroup[] = ['overdue', 'pending', 'paid', 'other']

export const PAYMENT_GROUP_META: Record<PropertyPaymentGroup, { label: string; icon: string }> = {
  overdue: { label: 'Con retrasos', icon: '⚠️' },
  pending: { label: 'Pendientes este mes', icon: '◷' },
  paid: { label: 'Pagados este mes', icon: '✓' },
  other: { label: 'Sin cobro este mes', icon: '·' },
}

/** Importe realmente recibido de un cobro; si está pagado sin desglose, el importe previsto. */
export function receivedForPayment(
  payment?: Pick<RentPayment, 'receivedAmount' | 'isPaid' | 'amount'>,
  fallbackAmount = 0,
): number {
  if (!payment) return 0
  return payment.receivedAmount ?? (payment.isPaid ? (payment.amount || fallbackAmount) : 0)
}

/**
 * Resumen de cobros de un inmueble para el listado general:
 * atrasos de meses anteriores y situación del mes actual.
 */
export function summarizePropertyPayments({
  property,
  payments,
  year,
  month,
  reference = new Date(),
}: {
  property: Property
  payments: RentPayment[]
  year: number
  month: number
  reference?: Date
}): PropertyPaymentStatus {
  const empty: PropertyPaymentStatus = {
    collected: 0,
    currentDue: 0,
    currentPending: 0,
    currentPaid: false,
    currentApplicable: false,
    arrearsCount: 0,
    arrearsAmount: 0,
  }

  // Solo los inmuebles alquilados generan cobros; vacíos, uso propio y
  // asociados sin renta quedan fuera de los filtros y de los atrasos.
  if (property.status !== 'rented' || isLinkedWithoutRent(property, reference)) return empty

  const yearPayments = payments.filter((payment) => payment.propertyId === property.id && payment.year === year)
  const paymentByMonth = new Map(yearPayments.map((payment) => [payment.month, payment]))

  let arrearsCount = 0
  let arrearsAmount = 0
  // Los atrasos se calculan con el calendario, no solo con los documentos
  // de cobro existentes: un mes vencido sin pago también está en retraso.
  for (let previousMonth = 1; previousMonth < month; previousMonth++) {
    if (!isRentApplicableForMonth(property, year, previousMonth)) continue
    const due = rentAmountForMonth(property, year, previousMonth)
    if (due <= 0) continue
    const received = receivedForPayment(paymentByMonth.get(previousMonth), due)
    if (received < due) {
      arrearsCount += 1
      arrearsAmount += due - received
    }
  }

  const currentDue = rentAmountForMonth(property, year, month)
  const currentApplicable = isRentApplicableForMonth(property, year, month)
  const received = currentApplicable ? receivedForPayment(paymentByMonth.get(month), currentDue) : 0

  return {
    collected: received,
    currentDue,
    currentPending: currentApplicable && currentDue > 0 ? Math.max(0, currentDue - received) : 0,
    currentPaid: currentApplicable && currentDue > 0 && received >= currentDue,
    currentApplicable,
    arrearsCount,
    arrearsAmount,
  }
}

export function matchesPaymentFilter(filter: PropertyPaymentFilter, status?: PropertyPaymentStatus): boolean {
  if (filter === 'all') return true
  if (!status) return false
  if (filter === 'overdue') return status.arrearsCount > 0
  if (filter === 'pending') return status.currentApplicable && status.currentDue > 0 && !status.currentPaid
  return status.currentPaid
}

/** Bucket único para agrupar y ordenar por prioridad de cobro. */
export function paymentGroupFor(status?: PropertyPaymentStatus): PropertyPaymentGroup {
  if (!status) return 'other'
  if (status.arrearsCount > 0) return 'overdue'
  if (status.currentApplicable && status.currentDue > 0 && !status.currentPaid) return 'pending'
  if (status.currentPaid) return 'paid'
  return 'other'
}

export function paymentPriority(status?: PropertyPaymentStatus): number {
  return PAYMENT_GROUP_ORDER.indexOf(paymentGroupFor(status))
}
