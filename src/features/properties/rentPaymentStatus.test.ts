import { describe, expect, it } from 'vitest'
import { resolveAutoRentStatus, resolveRentStatus } from './rentPaymentStatus'

const base = {
  rentApplicable: true,
  due: 1000,
  isFuture: false,
  isCurrent: false,
}

describe('resolveAutoRentStatus', () => {
  it('no aplica cuando no hay renta o no es aplicable', () => {
    expect(resolveAutoRentStatus({ ...base, received: 0, rentApplicable: false })).toBe('na')
    expect(resolveAutoRentStatus({ ...base, received: 0, due: 0 })).toBe('na')
  })

  it('mantiene el color de cobro y no lo convierte en cambio de renta', () => {
    expect(resolveAutoRentStatus({ ...base, received: 0 })).toBe('overdue')
    expect(resolveAutoRentStatus({ ...base, received: 0, isCurrent: true })).toBe('current')
    expect(resolveAutoRentStatus({ ...base, received: 0, isFuture: true })).toBe('future')
  })

  it('distingue cobro parcial, completo y exceso', () => {
    expect(resolveAutoRentStatus({ ...base, received: 300 })).toBe('partial')
    expect(resolveAutoRentStatus({ ...base, received: 1000 })).toBe('paid')
    expect(resolveAutoRentStatus({ ...base, received: 1200 })).toBe('overpaid')
  })
})

describe('resolveRentStatus', () => {
  it('respeta el estado manual y usa el automático con auto', () => {
    expect(resolveRentStatus('rent-change', 'paid')).toBe('rent-change')
    expect(resolveRentStatus('auto', 'paid')).toBe('paid')
    expect(resolveRentStatus(undefined, 'overdue')).toBe('overdue')
  })
})
