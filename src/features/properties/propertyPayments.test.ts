import { describe, expect, it } from 'vitest'
import type { Property, RentPayment } from '@/types'
import {
  matchesPaymentFilter,
  paymentGroupFor,
  paymentPriority,
  receivedForPayment,
  summarizePropertyPayments,
} from './propertyPayments'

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
    monthlyRent: 1000,
    ...overrides,
  }
}

function payment(overrides: Partial<RentPayment> = {}): RentPayment {
  return {
    id: 'pay1',
    propertyId: 'p1',
    year: 2026,
    month: 6,
    amount: 1000,
    isPaid: false,
    invoiceIssued: false,
    ...overrides,
  }
}

describe('summarizePropertyPayments', () => {
  it('calcula lo que falta con un cobro parcial', () => {
    const status = summarizePropertyPayments({
      property: property({ rentStartMonth: '2026-06' }),
      payments: [payment({ receivedAmount: 300 })],
      year: 2026,
      month: 6,
      reference: new Date(2026, 5, 15),
    })
    expect(status.collected).toBe(300)
    expect(status.currentDue).toBe(1000)
    expect(status.currentPending).toBe(700)
    expect(status.currentPaid).toBe(false)
    expect(status.arrearsCount).toBe(0)
  })

  it('marca como pagado cuando lo recibido cubre la renta', () => {
    const status = summarizePropertyPayments({
      property: property({ rentStartMonth: '2026-06' }),
      payments: [payment({ receivedAmount: 1000, isPaid: true })],
      year: 2026,
      month: 6,
      reference: new Date(2026, 5, 15),
    })
    expect(status.currentPending).toBe(0)
    expect(status.currentPaid).toBe(true)
  })

  it('cuenta atrasos de meses anteriores sin cobro registrado', () => {
    const status = summarizePropertyPayments({
      property: property({ rentStartMonth: '2026-01' }),
      payments: [],
      year: 2026,
      month: 3,
      reference: new Date(2026, 2, 15),
    })
    expect(status.arrearsCount).toBe(2)
    expect(status.arrearsAmount).toBe(2000)
    expect(status.currentPending).toBe(1000)
  })

  it('no genera cobros en un inmueble que no está alquilado', () => {
    const status = summarizePropertyPayments({
      property: property({ status: 'vacant', monthlyRent: 1000 }),
      payments: [],
      year: 2026,
      month: 6,
      reference: new Date(2026, 5, 15),
    })
    expect(status).toMatchObject({ collected: 0, currentPending: 0, arrearsCount: 0, currentApplicable: false })
  })

  it('no genera cobros en un inmueble asociado sin renta', () => {
    const status = summarizePropertyPayments({
      property: property({ linkedPropertyId: 'principal', monthlyRent: 0 }),
      payments: [payment({ receivedAmount: 300 })],
      year: 2026,
      month: 6,
      reference: new Date(2026, 5, 15),
    })
    expect(status).toMatchObject({ collected: 0, currentPending: 0, arrearsCount: 0, currentApplicable: false })
  })
})

describe('filtros y prioridad de pago', () => {
  const partial = summarizePropertyPayments({
    property: property({ rentStartMonth: '2026-06' }),
    payments: [payment({ receivedAmount: 300 })],
    year: 2026,
    month: 6,
    reference: new Date(2026, 5, 15),
  })
  const overdue = summarizePropertyPayments({
    property: property({ rentStartMonth: '2026-01' }),
    payments: [],
    year: 2026,
    month: 3,
    reference: new Date(2026, 2, 15),
  })

  it('distingue pendiente, pagado y con retrasos', () => {
    expect(matchesPaymentFilter('pending', partial)).toBe(true)
    expect(matchesPaymentFilter('paid', partial)).toBe(false)
    expect(matchesPaymentFilter('overdue', partial)).toBe(false)
    expect(matchesPaymentFilter('overdue', overdue)).toBe(true)
  })

  it('ordena por prioridad: retrasos, pendientes, pagados y sin cobro', () => {
    expect(paymentPriority(overdue)).toBe(0)
    expect(paymentPriority(partial)).toBe(1)
    expect(paymentGroupFor(undefined)).toBe('other')
    expect(paymentPriority(undefined)).toBe(3)
  })
})

describe('receivedForPayment', () => {
  it('usa el importe recibido y recurre al previsto solo si está pagado', () => {
    expect(receivedForPayment(undefined)).toBe(0)
    expect(receivedForPayment(payment({ receivedAmount: 300 }))).toBe(300)
    expect(receivedForPayment(payment({ isPaid: true }))).toBe(1000)
    expect(receivedForPayment(payment({ isPaid: true, amount: 0 }), 800)).toBe(800)
    expect(receivedForPayment(payment())).toBe(0)
  })
})
