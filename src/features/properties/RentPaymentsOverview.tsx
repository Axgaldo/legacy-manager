import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Property, PropertyType, RentPayment } from '@/types'
import { subscribeToAllYearPayments } from './paymentsService'
import { isRentApplicableForMonth, rentAmountForMonth } from './rentRates'
import { propertySlug } from '@/utils/slugs'
import { RENT_STATUS_META, resolveAutoRentStatus, resolveRentStatus } from './rentPaymentStatus'
import { useMoney } from '@/features/privacy/money'
import { useOwners } from '@/features/owners/OwnerProvider'
import { isYearInRange, yearOptions } from '@/utils/years'
import { useEarliestDataYear } from './earliestYear'
import {
  PROPERTY_TYPE_ICONS,
  PROPERTY_TYPE_LABELS,
  PROPERTY_TYPE_ORDER,
  sortProperties,
  type PropertySortBy,
} from './propertyList'

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const STATUS_TEXT: Record<string, string> = {
  paid: 'text-emerald-300',
  partial: 'text-red-300',
  overdue: 'text-red-300',
  overpaid: 'text-amber-300',
  'rent-change': 'text-sky-300',
  current: 'text-amber-300',
  future: 'text-slate-500',
  na: 'text-slate-600',
}

type RentalStatusFilter = 'rented' | 'vacant' | 'owner-use' | 'all'
type PaymentFilter = 'all' | 'overdue' | 'ok'
type RentalSort = 'name-asc' | 'name-desc' | 'type'

function parseStatus(value: string | null): RentalStatusFilter {
  return value === 'all' || value === 'vacant' || value === 'owner-use' ? value : 'rented'
}
function parsePayment(value: string | null): PaymentFilter {
  return value === 'overdue' || value === 'ok' ? value : 'all'
}
function parseSort(value: string | null): RentalSort {
  return value === 'name-desc' || value === 'type' ? value : 'name-asc'
}

export default function RentPaymentsOverview({ properties }: { properties: Property[] }) {
  const now = new Date()
  const money = useMoney()
  const euro = (amount: number) => money.formatEuro(amount)
  const { resolveName } = useOwners()
  const [searchParams, setSearchParams] = useSearchParams()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1
  const [year, setYear] = useState(() => {
    const value = Number(searchParams.get('ano'))
    return isYearInRange(value, currentYear) ? value : currentYear
  })
  const [statusFilter, setStatusFilter] = useState<RentalStatusFilter>(() => parseStatus(searchParams.get('estado')))
  const [paymentFilter, setPaymentFilter] = useState<PaymentFilter>(() => parsePayment(searchParams.get('cobros')))
  const [ownerFilter, setOwnerFilter] = useState(() => searchParams.get('propietario') ?? 'all')
  const [typeFilter, setTypeFilter] = useState<'all' | PropertyType>(() => {
    const value = searchParams.get('tipo')
    return value && PROPERTY_TYPE_ORDER.includes(value as PropertyType) ? value as PropertyType : 'all'
  })
  const [provinceFilter, setProvinceFilter] = useState(() => searchParams.get('provincia') ?? 'all')
  const [sortBy, setSortBy] = useState<RentalSort>(() => parseSort(searchParams.get('orden')))
  const [searchQuery, setSearchQuery] = useState('')
  const [payments, setPayments] = useState<RentPayment[]>([])

  const earliestPaymentYear = useEarliestDataYear(['rentPayments'])
  const earliestPropertyYear = useMemo(() => {
    const years = properties
      .map((property) => Number(property.rentStartMonth?.slice(0, 4)))
      .filter((value) => Number.isInteger(value) && value > 0)
    return years.length ? Math.min(...years) : null
  }, [properties])
  const firstDataYear = useMemo(() => {
    const years = [earliestPaymentYear, earliestPropertyYear].filter((value): value is number => value !== null)
    return years.length ? Math.min(...years) : null
  }, [earliestPaymentYear, earliestPropertyYear])
  const years = useMemo(
    () => yearOptions(currentYear, firstDataYear === null ? year : Math.min(firstDataYear, year)),
    [currentYear, firstDataYear, year],
  )

  useEffect(() => subscribeToAllYearPayments(year, setPayments), [year])

  const ownerOptions = useMemo(() => {
    const counts = new Map<string, number>()
    properties.forEach((property) => {
      const name = resolveName(property.ownerId, property.owner)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    })
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value, 'es'))
  }, [properties, resolveName])

  const typeOptions = useMemo(() => PROPERTY_TYPE_ORDER
    .filter((type) => properties.some((property) => property.type === type))
    .map((type) => ({
      value: type,
      label: PROPERTY_TYPE_LABELS[type],
      icon: PROPERTY_TYPE_ICONS[type],
      count: properties.filter((property) => property.type === type).length,
    })), [properties])

  const provinceOptions = useMemo(() => {
    const counts = new Map<string, number>()
    properties.forEach((property) => {
      const province = property.province?.trim() || 'Sin provincia'
      counts.set(province, (counts.get(province) ?? 0) + 1)
    })
    return Array.from(counts.entries())
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => a.value.localeCompare(b.value, 'es'))
  }, [properties])

  useEffect(() => {
    if (ownerFilter !== 'all' && !ownerOptions.some((option) => option.value === ownerFilter)) setOwnerFilter('all')
  }, [ownerFilter, ownerOptions])
  useEffect(() => {
    if (typeFilter !== 'all' && !typeOptions.some((option) => option.value === typeFilter)) setTypeFilter('all')
  }, [typeFilter, typeOptions])
  useEffect(() => {
    if (provinceFilter !== 'all' && !provinceOptions.some((option) => option.value === provinceFilter)) setProvinceFilter('all')
  }, [provinceFilter, provinceOptions])

  // Mantiene los filtros en la URL para poder compartir la vista.
  useEffect(() => {
    const next = new URLSearchParams(searchParams)
    if (statusFilter === 'rented') next.delete('estado')
    else next.set('estado', statusFilter)
    if (paymentFilter === 'all') next.delete('cobros')
    else next.set('cobros', paymentFilter)
    if (ownerFilter === 'all') next.delete('propietario')
    else next.set('propietario', ownerFilter)
    if (typeFilter === 'all') next.delete('tipo')
    else next.set('tipo', typeFilter)
    if (provinceFilter === 'all') next.delete('provincia')
    else next.set('provincia', provinceFilter)
    if (sortBy === 'name-asc') next.delete('orden')
    else next.set('orden', sortBy)
    if (year === currentYear) next.delete('ano')
    else next.set('ano', String(year))
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true })
  }, [statusFilter, paymentFilter, ownerFilter, typeFilter, provinceFilter, sortBy, year, currentYear, searchParams, setSearchParams])

  const paymentByPropertyMonth = useMemo(
    () => new Map(payments.map((payment) => [`${payment.propertyId}_${payment.month}`, payment])),
    [payments],
  )
  const dueMonths = year < currentYear ? 12 : year === currentYear ? currentMonth - 1 : 0

  const arrearsByProperty = useMemo(() => {
    const result = new Map<string, boolean>()
    properties.forEach((property) => {
      if (property.status === 'owner-use') {
        result.set(property.id, false)
        return
      }
      let hasArrears = false
      for (let month = 1; month <= dueMonths; month++) {
        if (!isRentApplicableForMonth(property, year, month)) continue
        const due = rentAmountForMonth(property, year, month)
        if (due <= 0) continue
        const payment = paymentByPropertyMonth.get(`${property.id}_${month}`)
        const received = payment?.receivedAmount ?? (payment?.isPaid ? payment.amount : 0)
        if (received < due) {
          hasArrears = true
          break
        }
      }
      result.set(property.id, hasArrears)
    })
    return result
  }, [properties, year, dueMonths, paymentByPropertyMonth])

  const filteredProperties = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase('es')
    return properties.filter((property) => {
      if (statusFilter !== 'all' && property.status !== statusFilter) return false
      if (ownerFilter !== 'all' && resolveName(property.ownerId, property.owner) !== ownerFilter) return false
      if (typeFilter !== 'all' && property.type !== typeFilter) return false
      const province = property.province?.trim() || 'Sin provincia'
      if (provinceFilter !== 'all' && province !== provinceFilter) return false
      if (paymentFilter === 'overdue' && !arrearsByProperty.get(property.id)) return false
      if (paymentFilter === 'ok' && arrearsByProperty.get(property.id)) return false
      if (query) {
        const haystack = [property.name, property.address, property.city, province].join(' ').toLocaleLowerCase('es')
        if (!haystack.includes(query)) return false
      }
      return true
    })
  }, [properties, statusFilter, ownerFilter, typeFilter, provinceFilter, paymentFilter, arrearsByProperty, resolveName, searchQuery])

  const sortedProperties = useMemo(() => {
    if (sortBy === 'type') {
      return [...filteredProperties].sort((a, b) => {
        const rankA = PROPERTY_TYPE_ORDER.indexOf(a.type)
        const rankB = PROPERTY_TYPE_ORDER.indexOf(b.type)
        return (rankA === -1 ? PROPERTY_TYPE_ORDER.length : rankA) - (rankB === -1 ? PROPERTY_TYPE_ORDER.length : rankB)
          || a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' })
      })
    }
    return sortProperties(filteredProperties, sortBy as PropertySortBy)
  }, [filteredProperties, sortBy])

  const resetFilters = () => {
    setStatusFilter('rented')
    setPaymentFilter('all')
    setOwnerFilter('all')
    setTypeFilter('all')
    setProvinceFilter('all')
    setSortBy('name-asc')
    setSearchQuery('')
  }

  const linkedPropertyFor = (property: Property) => (
    property.linkedPropertyId ? properties.find((item) => item.id === property.linkedPropertyId) : undefined
  )

  const renderMonth = (property: Property, month: number) => {
    const payment = paymentByPropertyMonth.get(`${property.id}_${month}`)
    const applicable = isRentApplicableForMonth(property, year, month)
    const due = rentAmountForMonth(property, year, month)
    const received = applicable ? payment?.receivedAmount ?? (payment?.isPaid ? payment.amount : 0) : 0
    const isFuture = year > currentYear || (year === currentYear && month > currentMonth)
    const isCurrent = year === currentYear && month === currentMonth
    const rentChanged = property.rentHistory?.some((rate) => rate.effectiveFrom === `${year}-${String(month).padStart(2, '0')}`) ?? false
    const status = resolveRentStatus(payment?.manualStatus, resolveAutoRentStatus({ rentApplicable: applicable, received, due, isFuture, isCurrent, rentChanged }))
    const meta = RENT_STATUS_META[status]
    const color = STATUS_TEXT[status] ?? 'text-slate-600'
    let content = '·'
    if (status === 'na') content = '—'
    else if (status === 'paid') content = `${meta.icon} ${received > 0 ? euro(received) : ''}`
    else if (status === 'partial') content = `${meta.icon} ${euro(received)}`
    else if (status === 'overdue') content = `${meta.icon} Retraso`
    else if (status === 'overpaid') content = `${meta.icon} ${euro(received)}`
    else if (status === 'rent-change') content = `${meta.icon} Cambio`
    else if (status === 'current') content = `${meta.icon} ${received > 0 ? euro(received) : 'En curso'}`
    return (
      <td
        key={month}
        title={`${meta.label}: ${euro(received)} de ${euro(due)}`}
        className={`px-2 py-3 text-center font-semibold tabular-nums ${color}`}
      >
        {content}
      </td>
    )
  }

  return <section className="space-y-4">
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h3 className="text-lg font-semibold text-slate-100">Alquileres por inmueble y mes</h3>
        <p className="mt-1 text-sm text-slate-400">Cada celda muestra el estado y el importe recibido.</p>
      </div>
      <label className="text-xs text-slate-400">Año <select value={year} onChange={(event) => setYear(Number(event.target.value))} className="ml-2 rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100">{years.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
    </header>

    <div className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <input
          value={searchQuery}
          onChange={(event) => setSearchQuery(event.target.value)}
          placeholder="Buscar por nombre, dirección, municipio o provincia…"
          className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none lg:flex-1"
        />
        <button type="button" onClick={resetFilters} className="rounded-xl border border-slate-700 px-3 py-2 text-xs font-semibold text-slate-300 hover:border-teal-600 hover:text-teal-200">
          Limpiar filtros
        </button>
      </div>
      <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2 xl:grid-cols-3">
        <label className="flex flex-col gap-1 text-slate-400">Estado actual
          <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value as RentalStatusFilter)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100">
            <option value="rented">Alquilados</option>
            <option value="vacant">Vacíos</option>
            <option value="owner-use">Uso propio</option>
            <option value="all">Todos</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400">Cobros
          <select value={paymentFilter} onChange={(event) => setPaymentFilter(event.target.value as PaymentFilter)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100">
            <option value="all">Todos</option>
            <option value="overdue">Con retrasos</option>
            <option value="ok">Al día</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400">Propietario
          <select value={ownerFilter} onChange={(event) => setOwnerFilter(event.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100">
            <option value="all">Todos</option>
            {ownerOptions.map((option) => <option key={option.value} value={option.value}>{option.value} ({option.count})</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400">Tipo
          <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value as 'all' | PropertyType)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100">
            <option value="all">Todos</option>
            {typeOptions.map((option) => <option key={option.value} value={option.value}>{option.icon} {option.label} ({option.count})</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400">Provincia
          <select value={provinceFilter} onChange={(event) => setProvinceFilter(event.target.value)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100">
            <option value="all">Todas</option>
            {provinceOptions.map((option) => <option key={option.value} value={option.value}>{option.value} ({option.count})</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-slate-400">Ordenar
          <select value={sortBy} onChange={(event) => setSortBy(event.target.value as RentalSort)} className="rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-slate-100">
            <option value="name-asc">Nombre A-Z</option>
            <option value="name-desc">Nombre Z-A</option>
            <option value="type">Tipo de inmueble</option>
          </select>
        </label>
      </div>
    </div>

    <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-900">
      <table className="min-w-[980px] w-full border-collapse text-xs">
        <thead><tr className="border-b border-slate-700 bg-slate-950/70 text-slate-400"><th className="sticky left-0 z-10 min-w-44 bg-slate-950 px-4 py-3 text-left">Inmueble</th>{MONTHS.map((month) => <th key={month} className="min-w-16 px-2 py-3 text-center">{month}</th>)}</tr></thead>
        <tbody className="divide-y divide-slate-800">
          {sortedProperties.map((property) => {
            const linked = linkedPropertyFor(property)
            const isOwnerUse = property.status === 'owner-use'
            const hasRent = MONTHS.some((_, index) => rentAmountForMonth(property, year, index + 1) > 0)
            const isLinked = Boolean(property.linkedPropertyId) && !hasRent
            if (isOwnerUse || isLinked) {
              return (
                <tr key={property.id} className="bg-slate-950/30">
                  <th className="sticky left-0 bg-slate-900 px-4 py-3 text-left font-medium text-slate-200">
                    <Link to={`/inmuebles/${propertySlug(property, properties)}`} className="hover:text-teal-300">{property.name}</Link>
                    <span className="mt-0.5 block text-[10px] font-normal text-slate-500">{PROPERTY_TYPE_ICONS[property.type]} {PROPERTY_TYPE_LABELS[property.type]} · {property.province || 'Sin provincia'}</span>
                  </th>
                  <td colSpan={MONTHS.length} className="px-4 py-3">
                    <span className="flex flex-wrap items-center gap-2">
                      {isOwnerUse && <span className="rounded-full border border-slate-700 bg-slate-800 px-2.5 py-1 text-[11px] font-semibold text-teal-200">🏠 Uso propio</span>}
                      {isLinked && (
                        <Link to={linked ? `/inmuebles/${propertySlug(linked, properties)}` : '/inmuebles'} className="rounded-full border border-teal-800 bg-teal-950/50 px-2.5 py-1 text-[11px] font-semibold text-teal-200 hover:border-teal-600 hover:text-teal-100">
                          🔗 Asociado a {linked?.name ?? 'inmueble'}
                        </Link>
                      )}
                    </span>
                  </td>
                </tr>
              )
            }
            return (
              <tr key={property.id} className="hover:bg-slate-800/50">
                <th className="sticky left-0 bg-slate-900 px-4 py-3 text-left font-medium text-slate-200">
                  <Link to={`/inmuebles/${propertySlug(property, properties)}`} className="hover:text-teal-300">{property.name}</Link>
                  <span className="mt-0.5 block text-[10px] font-normal text-slate-500">{PROPERTY_TYPE_ICONS[property.type]} {PROPERTY_TYPE_LABELS[property.type]} · {property.province || 'Sin provincia'}</span>
                </th>
                {MONTHS.map((_, index) => renderMonth(property, index + 1))}
              </tr>
            )
          })}
        </tbody>
        {sortedProperties.length > 0 && <tfoot><tr className="border-t border-slate-700 bg-slate-950/50 font-semibold text-slate-300"><th className="sticky left-0 bg-slate-950 px-4 py-3 text-left">Total recibido</th>{MONTHS.map((_, index) => { const total = sortedProperties.reduce((sum, property) => { const payment = paymentByPropertyMonth.get(`${property.id}_${index + 1}`); return sum + (payment?.receivedAmount ?? (payment?.isPaid ? payment.amount : 0)) }, 0); return <td key={index} className="px-2 py-3 text-center tabular-nums">{total ? euro(total) : '—'}</td> })}</tr></tfoot>}
      </table>
      {properties.length === 0 && <p className="p-8 text-center text-sm text-slate-400">No hay inmuebles registrados.</p>}
      {properties.length > 0 && sortedProperties.length === 0 && <p className="p-8 text-center text-sm text-slate-400">No hay inmuebles con estos filtros.</p>}
    </div>
    <p className="text-[11px] text-slate-500">✓ cobrado · ◒ parcial · ⚠ retraso · ▲ sobrepago · ↻ cambio de renta · ◷ mes en curso · · próximo · — no aplica porque aún no había contrato. Los colores pueden ajustarse manualmente desde la ficha del inmueble.</p>
  </section>
}
