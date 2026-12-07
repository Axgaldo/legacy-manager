import { useCallback, useState, useEffect, useMemo } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Property, PropertyStatus, PropertyType, AssetItem, RentPayment, RecurringExpenseSchedule, Tenant } from '@/types'
import { subscribeToProperties } from './propertiesService'
import { softDeleteProperty } from '@/features/trash/trashService'
import { subscribeToTenants } from '@/features/tenants/tenantsService'
import { subscribeToAssets } from '@/features/collections/assetsService'
import { subscribeToPaymentsThroughYear } from './paymentsService'
import { subscribeToAllRecurringExpenseSchedules } from './recurringExpensesService'
import { recurringMonthlyAverage, recurringMonthlyAverageForProperty } from './recurringExpensesLogic'
import PropertyModal from './PropertyModal'
import PropertyExpensesOverview from './PropertyExpensesOverview'
import RentPaymentsOverview from './RentPaymentsOverview'
import TaxOverview from './TaxOverview'
import { isLinkedWithoutRent, isRentApplicableForMonth, rentAmountForMonth } from './rentRates'
import { RENT_STATUS_META, resolveAutoRentStatus, resolveRentStatus } from './rentPaymentStatus'
import {
  PAYMENT_GROUP_META,
  PAYMENT_GROUP_ORDER,
  matchesPaymentFilter,
  paymentGroupFor,
  paymentPriority,
  receivedForPayment,
  summarizePropertyPayments,
  type PropertyPaymentFilter,
  type PropertyPaymentStatus,
} from './propertyPayments'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { pluralCount } from '@/utils/plural'
import { propertySlug } from '@/utils/slugs'
import { getDefaultOwner, getOwnerOptions } from '@/utils/owners'
import { useOwners } from '@/features/owners/OwnerProvider'
import { useMoney } from '@/features/privacy/money'
import { useToast } from '@/components/ui/ToastProvider'
import TenantsPage from '@/features/tenants/TenantsPage'
import {
  PROPERTY_TYPE_ICONS,
  PROPERTY_TYPE_LABELS,
  PROPERTY_TYPE_ORDER,
  groupProperties,
  isPropertyType,
  sortProperties,
  type PropertyGroupBy,
  type PropertySortBy,
} from './propertyList'

function PropertyRentValue({
  property,
  linked,
  properties,
  year,
  month,
}: {
  property: Property
  linked?: Property
  properties: Property[]
  year: number
  month: number
}) {
  const money = useMoney()
  const rent = rentAmountForMonth(property, year, month)
  if (property.status === 'owner-use') {
    return <span className="rounded-md border border-slate-700 bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-teal-200">🏠 Uso propio</span>
  }
  if (isLinkedWithoutRent(property, new Date(year, month - 1, 1))) {
    return linked
      ? <Link to={`/inmuebles/${propertySlug(linked, properties)}`} onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className="truncate text-right text-[11px] font-semibold text-teal-300 hover:text-teal-200" title={linked.name}>🔗 Asociado a {linked.name}</Link>
      : <span className="text-[11px] font-semibold text-teal-300">🔗 Asociado a inmueble</span>
  }
  if (property.status === 'rented') {
    return <span className="text-sm font-bold text-emerald-400">{money.formatEuro(rent)}/mes</span>
  }
  return <span className="text-xs italic text-slate-400">Sin alquiler activo</span>
}

function PropertyStatusBadge({ status }: { status: PropertyStatus }) {
  return (
    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-bold ${
      status === 'rented'
        ? 'border-emerald-800 bg-emerald-950/60 text-emerald-300'
        : status === 'vacant'
          ? 'border-amber-800 bg-amber-950/60 text-amber-300'
          : 'border-slate-700 bg-slate-800 text-teal-200'
    }`}>
      {status === 'rented' ? 'Alquilado' : status === 'vacant' ? 'Vacío' : 'Uso propio'}
    </span>
  )
}

function FilterSelect({
  label,
  icon,
  ariaLabel,
  value,
  onChange,
  options,
}: {
  label: string
  icon: string
  ariaLabel: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string }>
}) {
  return (
    <label className="group relative inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 py-1.5 pl-2.5 pr-8 text-xs transition hover:border-slate-500 focus-within:border-teal-500 focus-within:ring-1 focus-within:ring-teal-500/30">
      <span aria-hidden="true" className="text-sm text-slate-400">{icon}</span>
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
      <select
        aria-label={ariaLabel}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="cursor-pointer appearance-none bg-transparent text-xs font-semibold text-slate-100 focus:outline-none"
      >
        {options.map((option) => <option key={option.value} value={option.value} className="bg-slate-950 text-slate-100">{option.label}</option>)}
      </select>
      <svg className="pointer-events-none absolute right-2.5 h-3.5 w-3.5 text-slate-500 transition group-hover:text-slate-300 group-focus-within:text-teal-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
      </svg>
    </label>
  )
}

function MobileFilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  options: Array<{ value: string; label: string; disabled?: boolean }>
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs font-semibold text-slate-100 focus:border-teal-500 focus:outline-none"
      >
        {options.map((option) => (
          <option key={option.value} value={option.value} disabled={option.disabled} className="bg-slate-950 text-slate-100">
            {option.label}
          </option>
        ))}
      </select>
    </label>
  )
}

function lastMonthRentSummary(
  property: Property,
  paymentByPropertyMonth: Map<string, RentPayment>,
  now: Date,
) {
  const previous = new Date(now.getFullYear(), now.getMonth() - 1, 1)
  const year = previous.getFullYear()
  const month = previous.getMonth() + 1
  const payment = paymentByPropertyMonth.get(`${property.id}_${year}_${month}`)
  const applicable = isRentApplicableForMonth(property, year, month)
  const due = rentAmountForMonth(property, year, month)
  const received = applicable ? receivedForPayment(payment, due) : 0
  const status = resolveRentStatus(payment?.manualStatus, resolveAutoRentStatus({
    rentApplicable: applicable,
    received,
    due,
    isFuture: false,
    isCurrent: false,
  }))
  const rawLabel = previous.toLocaleDateString('es-ES', { month: 'short', year: 'numeric' })
  return {
    status,
    label: rawLabel.charAt(0).toUpperCase() + rawLabel.slice(1),
    meta: RENT_STATUS_META[status],
  }
}

function PropertyRow({
  property,
  properties,
  ownerName,
  tenantNames,
  paymentStatus,
  recurringAverage,
  paymentByPropertyMonth,
  today,
  onOpen,
  onEdit,
  onDelete,
}: {
  property: Property
  properties: Property[]
  ownerName: string
  tenantNames: string[]
  paymentStatus?: PropertyPaymentStatus
  recurringAverage: number
  paymentByPropertyMonth: Map<string, RentPayment>
  today: Date
  onOpen: () => void
  onEdit: () => void
  onDelete: () => void
}) {
  const money = useMoney()
  const linked = property.linkedPropertyId ? properties.find((item) => item.id === property.linkedPropertyId) : undefined
  const isSpecial = property.status === 'owner-use' || isLinkedWithoutRent(property, today)
  const lastMonth = lastMonthRentSummary(property, paymentByPropertyMonth, today)

  return (
    <div
      role="link"
      tabIndex={0}
      aria-label={`Abrir ${property.name}`}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          onOpen()
        }
      }}
      className="grid cursor-pointer grid-cols-1 gap-3 px-4 py-3.5 transition hover:bg-slate-800/40 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-teal-500 desktop:grid-cols-[minmax(0,2.2fr)_minmax(0,0.9fr)_minmax(0,1.1fr)_auto] desktop:items-center"
    >
      <div className="flex min-w-0 items-start gap-3">
        <span className="text-2xl shrink-0" aria-hidden="true">{PROPERTY_TYPE_ICONS[property.type] || '🏠'}</span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="truncate text-sm font-bold text-slate-100" title={property.name}>{property.name}</h4>
            <PropertyStatusBadge status={property.status} />
          </div>
          <p className="mt-0.5 truncate text-xs text-slate-400">
            {PROPERTY_TYPE_LABELS[property.type]} · {property.city} ({property.province}){property.address ? ` · ${property.address}` : ''}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px]">
            <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 font-semibold text-teal-200">👤 {ownerName}</span>
            {tenantNames.length > 0 && <span className="rounded-md border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">👥 {tenantNames.join(', ')}</span>}
          </div>
        </div>
      </div>

      <div className="flex flex-col gap-1 text-xs">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-slate-500">Renta</span>
          <PropertyRentValue property={property} linked={linked} properties={properties} year={today.getFullYear()} month={today.getMonth() + 1} />
        </div>
        {recurringAverage > 0 && <div className="flex justify-between gap-2 text-slate-500"><span>Gastos</span><span>{money.formatEuro(recurringAverage)}/mes</span></div>}
      </div>

      <div className="text-xs">
        {isSpecial ? (
          <p className="text-slate-500">Sin control de cobro mensual</p>
        ) : (
          <>
            <p className="text-[10px] text-slate-500">Último mes · {lastMonth.label}</p>
            <p className={`mt-0.5 font-semibold ${RENT_LIST_TEXT[lastMonth.status] ?? 'text-slate-500'}`}>
              {lastMonth.status === 'na' ? '— Sin contrato' : `${lastMonth.meta.icon} ${lastMonth.meta.label}`}
            </p>
          </>
        )}
        {paymentStatus?.arrearsCount ? (
          <p className="mt-1 text-[11px] font-semibold text-red-300">⚠ {pluralCount(paymentStatus.arrearsCount, 'atraso', 'atrasos')} · {money.formatEuro(paymentStatus.arrearsAmount)}</p>
        ) : null}
      </div>

      <div
        className="flex items-center gap-1 self-start desktop:self-center"
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.stopPropagation()}
      >
        <button type="button" onClick={onEdit} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-300 hover:bg-slate-800">Editar</button>
        <button type="button" onClick={onDelete} aria-label={`Mover ${property.name} a la papelera`} className="rounded-lg p-1.5 text-slate-400 hover:bg-red-950/50 hover:text-red-300">🗑</button>
        <span className="pl-1 text-slate-500" aria-hidden="true">→</span>
      </div>
    </div>
  )
}
type PropertyView = 'grid' | 'list'
type PropertyFilterFacet = 'status' | 'owner' | 'type' | 'province' | 'payment'
export type PropertiesTab = 'properties' | 'rentals' | 'expenses' | 'fiscal' | 'tenants'

const PROPERTY_LIST_STORAGE_KEY = 'legacy-manager:inmuebles:lista'
const RENT_LIST_TEXT: Record<string, string> = {
  paid: 'text-emerald-300',
  partial: 'text-red-300',
  overdue: 'text-red-300',
  overpaid: 'text-amber-300',
  'rent-change': 'text-sky-300',
  current: 'text-amber-300',
  future: 'text-slate-500',
  na: 'text-slate-500',
}

function readPropertyListStored(): { groupBy: PropertyGroupBy; sortBy: PropertySortBy; view: PropertyView } {
  try {
    const raw = window.localStorage.getItem(PROPERTY_LIST_STORAGE_KEY)
    const parsed = raw ? JSON.parse(raw) as { groupBy?: string; sortBy?: string; view?: string } : {}
    return {
      groupBy: parsed.groupBy === 'type' || parsed.groupBy === 'owner' || parsed.groupBy === 'province' || parsed.groupBy === 'payment'
        ? parsed.groupBy
        : 'none',
      sortBy: parsed.sortBy === 'name-desc' || parsed.sortBy === 'payment-priority' ? parsed.sortBy : 'name-asc',
      view: parsed.view === 'list' ? 'list' : 'grid',
    }
  } catch {
    return { groupBy: 'none', sortBy: 'name-asc', view: 'grid' }
  }
}

function parseTypeParam(value: string | null): PropertyType | null {
  return isPropertyType(value) ? value : null
}

function parseGroupParam(value: string | null): PropertyGroupBy | null {
  if (value === 'tipo') return 'type'
  if (value === 'propietario') return 'owner'
  if (value === 'provincia') return 'province'
  if (value === 'cobro') return 'payment'
  if (value === 'ninguno') return 'none'
  return null
}

function parseSortParam(value: string | null): PropertySortBy | null {
  if (value === 'nombre-desc') return 'name-desc'
  if (value === 'nombre-asc') return 'name-asc'
  if (value === 'prioridad') return 'payment-priority'
  return null
}

function parsePaymentFilterParam(value: string | null): PropertyPaymentFilter | null {
  if (value === 'retrasos') return 'overdue'
  if (value === 'pendientes') return 'pending'
  if (value === 'pagados') return 'paid'
  return null
}

function parseStatusParam(value: string | null): 'all' | PropertyStatus | null {
  if (value === 'todos') return 'all'
  if (value === 'alquilados') return 'rented'
  if (value === 'vacios') return 'vacant'
  if (value === 'propio') return 'owner-use'
  return null
}

function parseViewParam(value: string | null): PropertyView | null {
  if (value === 'lista') return 'list'
  if (value === 'cuadricula') return 'grid'
  return null
}

const OVERVIEW_TABS: Array<{ value: PropertiesTab; label: string; to: string }> = [
  { value: 'properties', label: 'Inmuebles', to: '/inmuebles' },
  { value: 'rentals', label: 'Alquileres', to: '/inmuebles/alquileres' },
  { value: 'expenses', label: 'Gastos', to: '/inmuebles/gastos' },
  { value: 'fiscal', label: 'Fiscal', to: '/inmuebles/fiscal' },
  { value: 'tenants', label: 'Inquilinos', to: '/inmuebles/inquilinos' },
]

export default function PropertiesPage({ tab = 'properties' }: { tab?: PropertiesTab }) {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const overview = tab
  const initialListPreferences = useMemo(readPropertyListStored, [])
  const [properties, setProperties] = useState<Property[]>([])
  const [assets, setAssets] = useState<AssetItem[]>([])
  const [tenants, setTenants] = useState<Tenant[]>([])
  const [rentPayments, setRentPayments] = useState<RentPayment[]>([])
  const [today, setToday] = useState(() => new Date())
  const [loading, setLoading] = useState(true)
  const [firestoreError, setFirestoreError] = useState<string | null>(null)
  const [recurringSchedules, setRecurringSchedules] = useState<RecurringExpenseSchedule[]>([])

  // Modals state
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [editingProperty, setEditingProperty] = useState<Property | null>(null)

  // Safe delete modal
  const [propertyToDelete, setPropertyToDelete] = useState<Property | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  // Filters & Search
  // Alquilados es el modo por defecto. El estado vive en la URL para que la
  // vista filtrada se pueda compartir y sobreviva a una recarga.
  const statusFilter = parseStatusParam(searchParams.get('estado')) ?? 'rented'
  const setStatusFilter = (value: 'all' | PropertyStatus) => {
    const next = new URLSearchParams(searchParams)
    next.set('estado', value === 'all' ? 'todos' : value === 'rented' ? 'alquilados' : value === 'vacant' ? 'vacios' : 'propio')
    setSearchParams(next, { replace: true })
  }
  const [ownerFilter, setOwnerFilter] = useState(() => searchParams.get('propietario') ?? 'all')
  const [provinceFilter, setProvinceFilter] = useState(() => searchParams.get('provincia') ?? 'all')
  const [typeFilter, setTypeFilter] = useState<'all' | PropertyType>(
    () => parseTypeParam(searchParams.get('tipo')) ?? 'all',
  )
  const [paymentFilter, setPaymentFilter] = useState<PropertyPaymentFilter>(
    () => parsePaymentFilterParam(searchParams.get('pago')) ?? 'all',
  )
  const [searchQuery, setSearchQuery] = useState('')
  const [groupBy, setGroupBy] = useState<PropertyGroupBy>(
    () => parseGroupParam(searchParams.get('agrupar')) ?? initialListPreferences.groupBy,
  )
  const [sortBy, setSortBy] = useState<PropertySortBy>(
    () => parseSortParam(searchParams.get('orden')) ?? initialListPreferences.sortBy,
  )
  const [view, setView] = useState<PropertyView>(
    () => parseViewParam(searchParams.get('vista')) ?? initialListPreferences.view,
  )

  // Las preferencias viajan en la URL, como en Bienes, y se recuerdan en el navegador.
  useEffect(() => {
    if (overview !== 'properties') return
    const next = new URLSearchParams(searchParams)
    if (groupBy === 'none') next.delete('agrupar')
    else next.set('agrupar', groupBy === 'type' ? 'tipo' : groupBy === 'province' ? 'provincia' : groupBy === 'payment' ? 'cobro' : 'propietario')
    if (sortBy === 'name-asc') next.delete('orden')
    else next.set('orden', sortBy === 'payment-priority' ? 'prioridad' : 'nombre-desc')
    if (view === 'grid') next.delete('vista')
    else next.set('vista', 'lista')
    if (ownerFilter === 'all') next.delete('propietario')
    else next.set('propietario', ownerFilter)
    if (provinceFilter === 'all') next.delete('provincia')
    else next.set('provincia', provinceFilter)
    if (typeFilter === 'all') next.delete('tipo')
    else next.set('tipo', typeFilter)
    if (paymentFilter === 'all') next.delete('pago')
    else next.set('pago', paymentFilter === 'overdue' ? 'retrasos' : paymentFilter === 'pending' ? 'pendientes' : 'pagados')
    if (next.toString() !== searchParams.toString()) setSearchParams(next, { replace: true })
    try {
      window.localStorage.setItem(PROPERTY_LIST_STORAGE_KEY, JSON.stringify({ groupBy, sortBy, view }))
    } catch {
      // Sin localStorage se sigue usando la URL.
    }
  }, [overview, groupBy, sortBy, view, ownerFilter, provinceFilter, typeFilter, paymentFilter, searchParams, setSearchParams])

  // El estado también se refleja en la URL desde la primera carga. Alquilados
  // es el valor por defecto, pero se escribe para que el enlace sea explícito.
  useEffect(() => {
    if (overview !== 'properties') return
    if (searchParams.get('estado') && parseStatusParam(searchParams.get('estado'))) return
    const next = new URLSearchParams(searchParams)
    next.set('estado', 'alquilados')
    setSearchParams(next, { replace: true })
  }, [overview, searchParams, setSearchParams])

  useEffect(() => {
    const unsubscribe = subscribeToProperties(
      (items) => {
        setProperties(items)
        setLoading(false)
        setFirestoreError(null)
      },
      (err) => {
        setFirestoreError(err.message)
        setLoading(false)
      },
    )
    return () => unsubscribe()
  }, [])

  useEffect(() => subscribeToAssets(setAssets, (error) => console.error('No se pudieron cargar los propietarios de bienes:', error)), [])
  useEffect(() => subscribeToTenants(setTenants, (error) => console.error('No se pudieron cargar los inquilinos:', error)), [])
  useEffect(() => subscribeToAllRecurringExpenseSchedules(setRecurringSchedules, (error) => console.error('No se pudieron cargar los gastos periódicos:', error)), [])

  const { owners, resolveName } = useOwners()
  const tenantNamesFor = useCallback((property: Property): string[] => {
    const linked = (property.tenantIds ?? [])
      .map((tenantId) => tenants.find((tenant) => tenant.id === tenantId)?.name)
      .filter((name): name is string => Boolean(name))
    if (linked.length) return linked
    const embedded = property.tenants?.map((tenant) => tenant.name).filter(Boolean) ?? []
    if (embedded.length) return embedded
    return property.tenantName ? [property.tenantName] : []
  }, [tenants])

  const ownerOptions = useMemo(() => getOwnerOptions(properties, assets, owners), [properties, assets, owners])
  const defaultOwner = getDefaultOwner(ownerOptions)

  useEffect(() => {
    return subscribeToPaymentsThroughYear(new Date().getFullYear(), setRentPayments, (error) => {
      console.error('No se pudo cargar el resumen de cobros:', error)
    })
  }, [])

  useEffect(() => {
    const timer = window.setInterval(() => setToday(new Date()), 60_000)
    return () => window.clearInterval(timer)
  }, [])

  const currentYear = today.getFullYear()
  const currentMonth = today.getMonth() + 1
  const currentMonthLabel = today.toLocaleDateString('es-ES', { month: 'long', year: 'numeric' })

  const paymentByPropertyMonth = useMemo(
    () => new Map(rentPayments.map((payment) => [`${payment.propertyId}_${payment.year}_${payment.month}`, payment])),
    [rentPayments],
  )

  const paymentStatusByProperty = useMemo(() => {
    const result = new Map<string, PropertyPaymentStatus>()
    properties.forEach((property) => {
      result.set(property.id, summarizePropertyPayments({
        property,
        payments: rentPayments,
        year: currentYear,
        month: currentMonth,
        reference: today,
      }))
    })
    return result
  }, [properties, rentPayments, currentYear, currentMonth, today])

  // La búsqueda se comparte entre el listado y los recuentos de cada filtro.
  const matchesSearch = useCallback((property: Property) => {
    const query = searchQuery.toLowerCase().trim()
    if (!query) return true
    const province = property.province?.trim() || 'Sin provincia'
    const ownerName = resolveName(property.ownerId, property.owner)
    return property.name.toLowerCase().includes(query)
      || property.address.toLowerCase().includes(query)
      || property.city.toLowerCase().includes(query)
      || province.toLowerCase().includes(query)
      || tenantNamesFor(property).some((tenantName) => tenantName.toLowerCase().includes(query))
      || ownerName.toLowerCase().includes(query)
  }, [searchQuery, tenantNamesFor, resolveName])

  const matchesFilters = useCallback((property: Property, ignore?: PropertyFilterFacet) => {
    if (ignore !== 'status' && statusFilter !== 'all' && property.status !== statusFilter) return false
    if (ignore !== 'type' && typeFilter !== 'all' && property.type !== typeFilter) return false
    if (ignore !== 'owner' && ownerFilter !== 'all' && resolveName(property.ownerId, property.owner) !== ownerFilter) return false
    const province = property.province?.trim() || 'Sin provincia'
    if (ignore !== 'province' && provinceFilter !== 'all' && province !== provinceFilter) return false
    if (ignore !== 'payment' && !matchesPaymentFilter(paymentFilter, paymentStatusByProperty.get(property.id))) return false
    return matchesSearch(property)
  }, [statusFilter, typeFilter, ownerFilter, provinceFilter, paymentFilter, paymentStatusByProperty, matchesSearch, resolveName])

  // Para cada filtro se cuentan los inmuebles que cumplen todos los demás.
  // Así los paréntesis responden a la combinación activa sin anularse entre sí.
  const facetBases = useMemo(() => ({
    status: properties.filter((property) => matchesFilters(property, 'status')),
    owner: properties.filter((property) => matchesFilters(property, 'owner')),
    type: properties.filter((property) => matchesFilters(property, 'type')),
    province: properties.filter((property) => matchesFilters(property, 'province')),
    payment: properties.filter((property) => matchesFilters(property, 'payment')),
  }), [properties, matchesFilters])

  const statusCounts = useMemo(() => {
    const counts = { all: facetBases.status.length, rented: 0, vacant: 0, 'owner-use': 0 }
    facetBases.status.forEach((property) => {
      if (property.status === 'rented') counts.rented += 1
      else if (property.status === 'vacant') counts.vacant += 1
      else counts['owner-use'] += 1
    })
    return counts
  }, [facetBases.status])

  const ownerCounts = useMemo(() => {
    const counts = new Map<string, number>()
    facetBases.owner.forEach((property) => {
      const name = resolveName(property.ownerId, property.owner)
      counts.set(name, (counts.get(name) ?? 0) + 1)
    })
    return counts
  }, [facetBases.owner, resolveName])

  // Solo los tipos que realmente se están usando, en el orden canónico.
  const typeOptions = useMemo(() => {
    const counts = new Map<PropertyType, number>()
    facetBases.type.forEach((property) => counts.set(property.type, (counts.get(property.type) ?? 0) + 1))
    return PROPERTY_TYPE_ORDER
      .filter((type) => properties.some((property) => property.type === type))
      .map((type) => ({
        value: type,
        label: PROPERTY_TYPE_LABELS[type],
        icon: PROPERTY_TYPE_ICONS[type],
        count: counts.get(type) ?? 0,
      }))
  }, [facetBases.type, properties])

  useEffect(() => {
    if (loading) return
    if (typeFilter !== 'all' && !typeOptions.some((option) => option.value === typeFilter)) {
      setTypeFilter('all')
    }
  }, [loading, typeOptions, typeFilter])

  const provinceOptions = useMemo(() => {
    const counts = new Map<string, number>()
    facetBases.province.forEach((property) => {
      const province = property.province?.trim() || 'Sin provincia'
      counts.set(province, (counts.get(province) ?? 0) + 1)
    })
    const used = new Set(properties.map((property) => property.province?.trim() || 'Sin provincia'))
    return Array.from(used)
      .map((value) => ({ value, count: counts.get(value) ?? 0 }))
      .sort((a, b) => a.value.localeCompare(b.value, 'es'))
  }, [facetBases.province, properties])

  useEffect(() => {
    if (loading) return
    if (provinceFilter !== 'all' && !provinceOptions.some((option) => option.value === provinceFilter)) {
      setProvinceFilter('all')
    }
  }, [loading, provinceOptions, provinceFilter])

  const paymentCounts = useMemo(() => {
    const counts = { all: facetBases.payment.length, overdue: 0, pending: 0, paid: 0 }
    facetBases.payment.forEach((property) => {
      const status = paymentStatusByProperty.get(property.id)
      if (matchesPaymentFilter('overdue', status)) counts.overdue += 1
      if (matchesPaymentFilter('pending', status)) counts.pending += 1
      if (matchesPaymentFilter('paid', status)) counts.paid += 1
    })
    return counts
  }, [facetBases.payment, paymentStatusByProperty])

  const currentMonthSummary = useMemo(() => {
    const rented = properties.filter((property) => property.status === 'rented')
    const expected = rented.reduce((sum, property) => sum + rentAmountForMonth(property, currentYear, currentMonth), 0)
    const collected = rented.reduce((sum, property) => sum + (paymentStatusByProperty.get(property.id)?.collected ?? 0), 0)
    const arrears = Array.from(paymentStatusByProperty.values())
    return {
      expected,
      collected,
      arrearsCount: arrears.reduce((sum, status) => sum + status.arrearsCount, 0),
      arrearsAmount: arrears.reduce((sum, status) => sum + status.arrearsAmount, 0),
    }
  }, [properties, paymentStatusByProperty, currentYear, currentMonth])

  // KPI Calculations
  const metrics = useMemo(() => {
    let totalMonthlyRent = 0
    let rentedCount = 0
    let vacantCount = 0
    let totalValue = 0

    properties.forEach((p) => {
      if (p.status === 'rented') {
        rentedCount += 1
        totalMonthlyRent += rentAmountForMonth(p, currentYear, currentMonth)
      } else if (p.status === 'vacant') {
        vacantCount += 1
      }
      totalValue += p.currentValue || 0
    })

    // Gastos fijos reales: media mensual de los gastos periódicos activos
    // (comunidad al mes, IBI anual / 12…). Los puntuales no son fijos.
    const totalMonthlyExpenses = recurringMonthlyAverage(recurringSchedules, today)
    const netMonthly = totalMonthlyRent - totalMonthlyExpenses

    return {
      totalCount: properties.length,
      rentedCount,
      vacantCount,
      totalMonthlyRent,
      totalMonthlyExpenses,
      netMonthly,
      totalValue,
    }
  }, [properties, recurringSchedules, today, currentYear, currentMonth])

  /** Media mensual de gastos periódicos por inmueble, para las tarjetas. */
  const recurringAverageByProperty = useMemo(() => {
    const result = new Map<string, number>()
    properties.forEach((property) => {
      result.set(property.id, recurringMonthlyAverageForProperty(recurringSchedules, property.id, today))
    })
    return result
  }, [properties, recurringSchedules, today])

  // Filtered properties
  const filteredProperties = useMemo(
    () => properties.filter((property) => matchesFilters(property)),
    [properties, matchesFilters],
  )

  const activeFilterCount = [
    statusFilter !== 'rented',
    ownerFilter !== 'all',
    typeFilter !== 'all',
    provinceFilter !== 'all',
    paymentFilter !== 'all',
    searchQuery.trim() !== '',
  ].filter(Boolean).length

  const clearFilters = () => {
    setStatusFilter('rented')
    setOwnerFilter('all')
    setTypeFilter('all')
    setProvinceFilter('all')
    setPaymentFilter('all')
    setSearchQuery('')
  }

  const sortedProperties = useMemo(
    () => sortProperties(
      filteredProperties,
      sortBy,
      (property) => paymentPriority(paymentStatusByProperty.get(property.id)),
    ),
    [filteredProperties, sortBy, paymentStatusByProperty],
  )
  const propertyGroups = useMemo(
    () => groupProperties(sortedProperties, groupBy, resolveName, {
      groupFor: (property) => paymentGroupFor(paymentStatusByProperty.get(property.id)),
      meta: PAYMENT_GROUP_META,
      order: PAYMENT_GROUP_ORDER,
    }),
    [sortedProperties, groupBy, resolveName, paymentStatusByProperty],
  )

  const handleOpenAddModal = () => {
    setEditingProperty(null)
    setIsModalOpen(true)
  }

  const handleOpenEditModal = (prop: Property) => {
    setEditingProperty(prop)
    setIsModalOpen(true)
  }

  const handleConfirmDelete = async () => {
    if (!propertyToDelete) return
    setIsDeleting(true)
    try {
      await softDeleteProperty(propertyToDelete.id)
      setPropertyToDelete(null)
      toast.showToast(`Inmueble «${propertyToDelete.name}» movido a la papelera.`, { kind: 'success' })
    } catch (err: any) {
      toast.showToast('Error al eliminar: ' + err.message, { kind: 'error' })
    } finally {
      setIsDeleting(false)
    }
  }

  const money = useMoney()
  const toast = useToast()

  return (
    <div className="space-y-7">
      {/* Page Header */}
      <div className="flex flex-col desktop:flex-row desktop:items-center desktop:justify-between gap-4 pb-2">
        <div>
          <h2 className="text-2xl font-bold text-slate-100 tracking-tight">Inmuebles</h2>
          <p className="text-sm text-slate-500 mt-0.5">
            Gestión y seguimiento patrimonial de inmuebles en España
          </p>
        </div>
        {overview === 'properties' && <button onClick={handleOpenAddModal} className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-teal-600"><span className="text-lg">＋</span>Añadir Inmueble</button>}
      </div>

      <div className="flex w-fit flex-wrap gap-1 rounded-xl border border-slate-800 bg-slate-900 p-1">
        {OVERVIEW_TABS.map((item) => (
          <button
            key={item.value}
            type="button"
            onClick={() => navigate(item.to)}
            aria-current={overview === item.value ? 'page' : undefined}
            className={`rounded-lg px-4 py-2 text-sm font-medium transition ${
              overview === item.value
                ? item.value === 'properties'
                  ? 'bg-slate-700 text-white'
                  : 'bg-teal-950 text-teal-200'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      {/* Firestore Security Rules Banner if error */}
      {firestoreError && (
        <div className="p-4 rounded-xl bg-amber-950/50 border border-amber-800 text-amber-200 text-sm flex items-start gap-3">
          <span className="text-lg">⚠️</span>
          <div>
            <p className="font-semibold">Aviso de permisos de Firestore:</p>
            <p className="text-xs text-amber-300/80 mt-0.5">
              Si acabas de empezar, asegúrate de haber pegado las reglas en Firebase Console → Firestore Database → pestaña "Reglas" y haber hecho clic en "Publicar".
            </p>
            <p className="text-[11px] font-mono text-amber-400/70 mt-1">{firestoreError}</p>
          </div>
        </div>
      )}

      {overview === 'properties' ? <>

      {/* KPI Cards Overview */}
      <div className="grid grid-cols-2 desktop:grid-cols-4 gap-4">
        {/* Total Inmuebles */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xs">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Inmuebles Totales
          </p>
          <div className="flex items-baseline gap-2 mt-2">
            <span className="text-2xl font-bold text-slate-100">{metrics.totalCount}</span>
            <span className="text-xs text-slate-500">
              ({metrics.rentedCount} alquilados · {metrics.vacantCount} vacíos)
            </span>
          </div>
        </div>

        {/* Ingresos Mensuales */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xs">
          <p className="text-xs font-semibold text-emerald-400 uppercase tracking-wider">
            Ingresos Brutos / Mes
          </p>
          <p className="text-2xl font-bold text-emerald-400 mt-2">
            {money.formatEuro(metrics.totalMonthlyRent)}
          </p>
        </div>

        {/* Gastos Mensuales */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xs">
          <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
            Gastos Periódicos / Mes
          </p>
          <p className="text-2xl font-bold text-slate-300 mt-2">
            {money.formatEuro(metrics.totalMonthlyExpenses)}
          </p>
          <p className="mt-1 text-[10px] text-slate-500">Media mensual de las obligaciones periódicas activas</p>
        </div>

        {/* Rendimiento Neto Mensual */}
        <div className="p-5 rounded-2xl bg-slate-900 border border-slate-800 shadow-xs">
          <p className="text-xs font-semibold text-teal-300 uppercase tracking-wider">
            Flujo Neto / Mes
          </p>
          <p
            className={`text-2xl font-bold mt-2 ${
              metrics.netMonthly >= 0 ? 'text-teal-200' : 'text-red-400'
            }`}
          >
            {money.formatEuro(metrics.netMonthly)}
          </p>
        </div>
      </div>

      <section aria-label="Resumen de alquileres del mes" className="grid grid-cols-1 gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-4 desktop:grid-cols-3 desktop:p-5">
        <button
          type="button"
          onClick={() => setPaymentFilter(paymentFilter === 'pending' ? 'all' : 'pending')}
          title="Ver inmuebles con el mes actual pendiente"
          className={`rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 ${
            paymentFilter === 'pending' ? 'border-amber-700 bg-amber-950/20' : 'border-transparent hover:border-slate-700 hover:bg-slate-800/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Mes actual</p>
          <p className="mt-1 text-base font-semibold capitalize text-slate-100">{currentMonthLabel}</p>
          <p className="mt-1 text-xs text-slate-500">Cobros esperados: {money.formatEuro(currentMonthSummary.expected)}</p>
        </button>
        <button
          type="button"
          onClick={() => setPaymentFilter(paymentFilter === 'paid' ? 'all' : 'paid')}
          title="Ver inmuebles con el mes actual pagado"
          className={`rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 desktop:border-l desktop:border-l-slate-800 ${
            paymentFilter === 'paid' ? 'border-emerald-700 bg-emerald-950/20' : 'border-transparent hover:border-slate-700 hover:bg-slate-800/40'
          }`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Cobrado este mes</p>
          <p className="mt-1 text-xl font-semibold text-teal-300">{money.formatEuro(currentMonthSummary.collected)}</p>
          <p className="mt-1 text-xs text-slate-500">{currentMonthSummary.expected > 0 ? `${Math.round(currentMonthSummary.collected / currentMonthSummary.expected * 100)}% de lo esperado` : 'Sin rentas previstas'}</p>
        </button>
        <button
          type="button"
          onClick={() => setPaymentFilter(paymentFilter === 'overdue' ? 'all' : 'overdue')}
          title="Ver inmuebles con atrasos"
          className={`rounded-xl border p-3 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500 desktop:border-l desktop:border-l-slate-800 ${
            paymentFilter === 'overdue' ? 'border-red-700 bg-red-950/20' : 'border-transparent hover:border-slate-700 hover:bg-slate-800/40'
          } ${currentMonthSummary.arrearsAmount > 0 ? 'text-red-300' : 'text-slate-300'}`}
        >
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Atrasos de meses anteriores</p>
          <p className="mt-1 text-xl font-semibold">{money.formatEuro(currentMonthSummary.arrearsAmount)}</p>
          <p className="mt-1 text-xs">{currentMonthSummary.arrearsCount ? `⚠ ${pluralCount(currentMonthSummary.arrearsCount, 'mensualidad pendiente', 'mensualidades pendientes')}` : '✓ Sin atrasos registrados'}</p>
        </button>
      </section>

      {/* Filter and Search Bar */}
      <div className="space-y-3 pt-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-400">
            Mostrando <strong className="text-slate-100">{filteredProperties.length}</strong> de {pluralCount(properties.length, 'inmueble', 'inmuebles')}
            {activeFilterCount > 0 && <span className="text-slate-500"> · {pluralCount(activeFilterCount, 'filtro activo', 'filtros activos')}</span>}
          </p>
          <button
            type="button"
            onClick={clearFilters}
            disabled={activeFilterCount === 0}
            className="rounded-xl border border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-300 transition hover:border-teal-600 hover:text-teal-200 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Limpiar filtros
          </button>
        </div>

        {/* En móvil cada filtro es un desplegable para no desbordar la pantalla. */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 desktop:hidden">
          <MobileFilterSelect
            label="Estado"
            value={statusFilter}
            onChange={(value) => setStatusFilter(value as 'all' | PropertyStatus)}
            options={[
              { value: 'rented', label: `Alquilados (${statusCounts.rented})`, disabled: statusCounts.rented === 0 && statusFilter !== 'rented' },
              { value: 'vacant', label: `Vacíos (${statusCounts.vacant})`, disabled: statusCounts.vacant === 0 && statusFilter !== 'vacant' },
              { value: 'owner-use', label: `Uso propio (${statusCounts['owner-use']})`, disabled: statusCounts['owner-use'] === 0 && statusFilter !== 'owner-use' },
              { value: 'all', label: `Todos (${statusCounts.all})`, disabled: statusCounts.all === 0 && statusFilter !== 'all' },
            ]}
          />
          <MobileFilterSelect
            label="Propietario"
            value={ownerFilter}
            onChange={setOwnerFilter}
            options={[
              { value: 'all', label: `Todos (${facetBases.owner.length})`, disabled: facetBases.owner.length === 0 && ownerFilter !== 'all' },
              ...ownerOptions.map(({ name }) => {
                const count = ownerCounts.get(name) ?? 0
                return { value: name, label: `${name} (${count})`, disabled: count === 0 && ownerFilter !== name }
              }),
            ]}
          />
          {typeOptions.length > 0 && (
            <MobileFilterSelect
              label="Tipo"
              value={typeFilter}
              onChange={(value) => setTypeFilter(value as 'all' | PropertyType)}
              options={[
                { value: 'all', label: `Todos (${facetBases.type.length})`, disabled: facetBases.type.length === 0 && typeFilter !== 'all' },
                ...typeOptions.map(({ value, label, icon, count }) => ({
                  value,
                  label: `${icon} ${label} (${count})`,
                  disabled: count === 0 && typeFilter !== value,
                })),
              ]}
            />
          )}
          {provinceOptions.length > 0 && (
            <MobileFilterSelect
              label="Provincia"
              value={provinceFilter}
              onChange={setProvinceFilter}
              options={[
                { value: 'all', label: `Todas (${facetBases.province.length})`, disabled: facetBases.province.length === 0 && provinceFilter !== 'all' },
                ...provinceOptions.map(({ value, count }) => ({
                  value,
                  label: `${value} (${count})`,
                  disabled: count === 0 && provinceFilter !== value,
                })),
              ]}
            />
          )}
          <MobileFilterSelect
            label="Cobros"
            value={paymentFilter}
            onChange={(value) => setPaymentFilter(value as PropertyPaymentFilter)}
            options={[
              { value: 'all', label: `Todos (${paymentCounts.all})`, disabled: paymentCounts.all === 0 && paymentFilter !== 'all' },
              { value: 'overdue', label: `Con retrasos (${paymentCounts.overdue})`, disabled: paymentCounts.overdue === 0 && paymentFilter !== 'overdue' },
              { value: 'pending', label: `Pendientes este mes (${paymentCounts.pending})`, disabled: paymentCounts.pending === 0 && paymentFilter !== 'pending' },
              { value: 'paid', label: `Pagados este mes (${paymentCounts.paid})`, disabled: paymentCounts.paid === 0 && paymentFilter !== 'paid' },
            ]}
          />
        </div>

        {/* Propietarios Filter */}
        <div className="hidden items-center gap-2 overflow-x-auto text-xs pb-1 desktop:flex">
          <span className="font-bold text-slate-500 uppercase text-[11px] shrink-0">Propietario:</span>
          <button
            onClick={() => setOwnerFilter('all')}
            disabled={facetBases.owner.length === 0 && ownerFilter !== 'all'}
            className={`px-3 py-1.5 rounded-xl font-semibold transition shrink-0 disabled:cursor-not-allowed disabled:opacity-40 ${
              ownerFilter === 'all'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'bg-slate-950 border border-slate-700 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Todos ({facetBases.owner.length})
          </button>
          {ownerOptions.map(({ name: o }) => {
            const count = ownerCounts.get(o) ?? 0
            return (
              <button
                key={o}
                onClick={() => setOwnerFilter(o)}
                disabled={count === 0 && ownerFilter !== o}
                className={`px-3 py-1.5 rounded-xl font-semibold transition shrink-0 flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-40 ${
                  ownerFilter === o
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'bg-slate-950 border border-slate-700 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>👤 {o}</span>
                <span className="opacity-75">({count})</span>
              </button>
            )
          })}
        </div>

        {/* Tipo de inmueble Filter: solo los tipos que se están usando */}
        {typeOptions.length > 0 && (
          <div className="hidden items-center gap-2 overflow-x-auto pb-1 text-xs desktop:flex">
            <span className="shrink-0 text-[11px] font-bold uppercase text-slate-500">Tipo:</span>
            <button
              onClick={() => setTypeFilter('all')}
              disabled={facetBases.type.length === 0 && typeFilter !== 'all'}
              className={`shrink-0 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                typeFilter === 'all'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Todos ({facetBases.type.length})
            </button>
            {typeOptions.map(({ value, label, icon, count }) => (
              <button
                key={value}
                onClick={() => setTypeFilter(value)}
                disabled={count === 0 && typeFilter !== value}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  typeFilter === value
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>{icon} {label}</span>
                <span className="opacity-75">({count})</span>
              </button>
            ))}
          </div>
        )}

        {/* Provincia Filter: solo las provincias en uso */}
        {provinceOptions.length > 0 && (
          <div className="hidden items-center gap-2 overflow-x-auto pb-1 text-xs desktop:flex">
            <span className="shrink-0 text-[11px] font-bold uppercase text-slate-500">Provincia:</span>
            <button
              onClick={() => setProvinceFilter('all')}
              disabled={facetBases.province.length === 0 && provinceFilter !== 'all'}
              className={`shrink-0 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                provinceFilter === 'all'
                  ? 'bg-teal-700 text-white shadow-xs'
                  : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
              }`}
            >
              Todas ({facetBases.province.length})
            </button>
            {provinceOptions.map(({ value, count }) => (
              <button
                key={value}
                onClick={() => setProvinceFilter(value)}
                disabled={count === 0 && provinceFilter !== value}
                className={`flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
                  provinceFilter === value
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
                }`}
              >
                <span>📍 {value}</span>
                <span className="opacity-75">({count})</span>
              </button>
            ))}
          </div>
        )}

        <div className="hidden items-center gap-2 overflow-x-auto pb-1 text-xs desktop:flex">
          <span className="shrink-0 text-[11px] font-bold uppercase text-slate-500">Cobros:</span>
          <button
            onClick={() => setPaymentFilter('all')}
            disabled={paymentCounts.all === 0 && paymentFilter !== 'all'}
            className={`shrink-0 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              paymentFilter === 'all'
                ? 'bg-teal-700 text-white shadow-xs'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            Todos ({paymentCounts.all})
          </button>
          <button
            onClick={() => setPaymentFilter('overdue')}
            disabled={paymentCounts.overdue === 0 && paymentFilter !== 'overdue'}
            className={`shrink-0 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              paymentFilter === 'overdue'
                ? 'bg-red-700 text-white shadow-xs'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            ⚠ Con retrasos ({paymentCounts.overdue})
          </button>
          <button
            onClick={() => setPaymentFilter('pending')}
            disabled={paymentCounts.pending === 0 && paymentFilter !== 'pending'}
            className={`shrink-0 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              paymentFilter === 'pending'
                ? 'bg-amber-700 text-white shadow-xs'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            ◷ Pendientes este mes ({paymentCounts.pending})
          </button>
          <button
            onClick={() => setPaymentFilter('paid')}
            disabled={paymentCounts.paid === 0 && paymentFilter !== 'paid'}
            className={`shrink-0 rounded-xl px-3 py-1.5 font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              paymentFilter === 'paid'
                ? 'bg-emerald-700 text-white shadow-xs'
                : 'border border-slate-700 bg-slate-950 text-slate-300 hover:bg-slate-800'
            }`}
          >
            ✓ Pagados este mes ({paymentCounts.paid})
          </button>
        </div>

        <div className="flex flex-col desktop:flex-row desktop:items-center justify-between gap-3">
          <div className="hidden items-center gap-2 desktop:flex">
            <span className="shrink-0 text-[11px] font-bold uppercase text-slate-500">Estado:</span>
            <div className="flex items-center gap-1.5 p-1 bg-slate-800/60 rounded-xl max-w-fit">
          <button
            onClick={() => setStatusFilter('rented')}
            disabled={statusCounts.rented === 0 && statusFilter !== 'rented'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              statusFilter === 'rented'
                ? 'bg-slate-950 text-emerald-300 shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Alquilados ({statusCounts.rented})
          </button>
          <button
            onClick={() => setStatusFilter('vacant')}
            disabled={statusCounts.vacant === 0 && statusFilter !== 'vacant'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              statusFilter === 'vacant'
                ? 'bg-slate-950 text-amber-300 shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Vacíos ({statusCounts.vacant})
          </button>
          <button
            onClick={() => setStatusFilter('owner-use')}
            disabled={statusCounts['owner-use'] === 0 && statusFilter !== 'owner-use'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              statusFilter === 'owner-use'
                ? 'bg-slate-950 text-teal-200 shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Uso propio ({statusCounts['owner-use']})
          </button>
          <button
            onClick={() => setStatusFilter('all')}
            disabled={statusCounts.all === 0 && statusFilter !== 'all'}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40 ${
              statusFilter === 'all'
                ? 'bg-slate-950 text-white shadow-xs'
                : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            Todos ({statusCounts.all})
          </button>
            </div>
          </div>

        <div className="relative">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nombre, calle o inquilino…"
            className="w-full desktop:w-72 px-3.5 py-2 pl-9 bg-slate-950 border border-slate-700 rounded-xl text-xs text-slate-100 placeholder:text-slate-500 focus:ring-2 focus:ring-teal-500 focus:outline-hidden"
          />
          <svg
            className="w-4 h-4 text-slate-400 absolute left-3 top-2.5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            label="Agrupar"
            icon="🗂"
            ariaLabel="Agrupar inmuebles"
            value={groupBy}
            onChange={(value) => setGroupBy(value as PropertyGroupBy)}
            options={[
              { value: 'none', label: 'Sin agrupar' },
              { value: 'type', label: 'Tipo de inmueble' },
              { value: 'owner', label: 'Propietario' },
              { value: 'province', label: 'Provincia' },
              { value: 'payment', label: 'Estado de cobro' },
            ]}
          />
          <FilterSelect
            label="Ordenar"
            icon="↕"
            ariaLabel="Ordenar inmuebles"
            value={sortBy}
            onChange={(value) => setSortBy(value as PropertySortBy)}
            options={[
              { value: 'name-asc', label: 'Nombre A-Z' },
              { value: 'name-desc', label: 'Nombre Z-A' },
              { value: 'payment-priority', label: 'Prioridad de pago' },
            ]}
          />
          <div className="inline-flex overflow-hidden rounded-xl border border-slate-700" role="group" aria-label="Vista de inmuebles">
            <button type="button" onClick={() => setView('list')} className={`px-3 py-2 text-xs font-semibold transition ${view === 'list' ? 'bg-teal-700 text-white' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}>☰ Lista</button>
            <button type="button" onClick={() => setView('grid')} className={`px-3 py-2 text-xs font-semibold transition ${view === 'grid' ? 'bg-teal-700 text-white' : 'bg-slate-950 text-slate-300 hover:bg-slate-800'}`}>▦ Cuadrícula</button>
          </div>
        </div>
      </div>
    </div>

      {/* Property Cards Grid */}
      {loading ? (
        <div className="text-center py-16">
          <div className="w-8 h-8 border-3 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto mb-3" />
          <p className="text-sm text-slate-500">Cargando inmuebles de Firestore…</p>
        </div>
      ) : filteredProperties.length === 0 ? (
        <div className="bg-slate-900 rounded-2xl border border-dashed border-slate-700 p-12 text-center max-w-lg mx-auto">
          <div className="w-14 h-14 rounded-2xl bg-slate-800 text-teal-300 text-2xl flex items-center justify-center mx-auto mb-4">
            🏢
          </div>
          <h3 className="text-base font-bold text-slate-100">
            {properties.length === 0 ? 'No hay inmuebles registrados aún' : 'No hay resultados'}
          </h3>
          <p className="text-xs text-slate-500 mt-1.5 max-w-xs mx-auto">
            {properties.length === 0
              ? 'Añade tu primer piso, local o garaje para llevar el control de alquileres, gastos y contratos.'
              : 'Prueba a cambiar el filtro o el término de búsqueda.'}
          </p>
          {properties.length === 0 && (
            <button
              onClick={handleOpenAddModal}
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-600 text-white rounded-xl text-xs font-semibold shadow-sm transition"
            >
              + Añadir Primer Inmueble
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {propertyGroups.map((group) => (
            <section key={group.key}>
              {group.label && (
                <header className="mb-3 flex items-center justify-between gap-3 px-1">
                  <h3 className="flex items-center gap-2 text-sm font-bold text-slate-200">
                    <span aria-hidden="true">{group.icon}</span>
                    {group.label}
                  </h3>
                  <span className="text-xs text-slate-500">{group.items.length} inmueble{group.items.length === 1 ? '' : 's'}</span>
                </header>
              )}
              {view === 'list' ? (
                <div className="divide-y divide-slate-800 overflow-hidden rounded-2xl border border-slate-800 bg-slate-900">
                  {group.items.map((prop) => (
                    <PropertyRow
                      key={prop.id}
                      property={prop}
                      properties={properties}
                      ownerName={resolveName(prop.ownerId, prop.owner)}
                      tenantNames={tenantNamesFor(prop)}
                      paymentStatus={paymentStatusByProperty.get(prop.id)}
                      recurringAverage={recurringAverageByProperty.get(prop.id) ?? 0}
                      paymentByPropertyMonth={paymentByPropertyMonth}
                      today={today}
                      onOpen={() => navigate(`/inmuebles/${propertySlug(prop, properties)}`)}
                      onEdit={() => handleOpenEditModal(prop)}
                      onDelete={() => setPropertyToDelete(prop)}
                    />
                  ))}
                </div>
              ) : (
              <div className="grid grid-cols-1 desktop:grid-cols-3 wide:grid-cols-4 gap-5">
                {group.items.map((prop) => (
            <div
              key={prop.id}
              role="link"
              tabIndex={0}
              aria-label={`Abrir ${prop.name}`}
              onClick={() => navigate(`/inmuebles/${propertySlug(prop, properties)}`)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); navigate(`/inmuebles/${propertySlug(prop, properties)}`) } }}
              className="group flex cursor-pointer flex-col justify-between overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-xs transition-all hover:border-slate-500 hover:shadow-md focus:outline-none focus:ring-2 focus:ring-teal-500"
            >
              {/* Card Header */}
              <div className="p-5 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-2xl shrink-0">{PROPERTY_TYPE_ICONS[prop.type] || '🏠'}</span>
                    <div className="min-w-0">
                      <h4 className="text-base font-bold text-slate-100 truncate" title={prop.name}>
                        {prop.name}
                      </h4>
                      <p className="text-xs text-slate-400 font-medium">
                        {PROPERTY_TYPE_LABELS[prop.type] || 'Inmueble'} · {prop.city} ({prop.province})
                      </p>
                      <div className="mt-1">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-800 text-teal-200 text-[10px] font-bold border border-slate-700">
                          👤 {resolveName(prop.ownerId, prop.owner)}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <span
                    className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                      prop.status === 'rented'
                        ? 'bg-emerald-950/60 text-emerald-300 border-emerald-800'
                        : prop.status === 'vacant'
                        ? 'bg-amber-950/60 text-amber-300 border-amber-800'
                        : 'bg-slate-800 text-teal-200 border-slate-700'
                    }`}
                  >
                    {prop.status === 'rented'
                      ? 'Alquilado'
                      : prop.status === 'vacant'
                      ? 'Vacío'
                      : 'Uso propio'}
                  </span>
                </div>

                {prop.address && (
                  <p className="text-xs text-slate-500 mt-2.5 flex items-center gap-1.5 truncate">
                    <span>📍</span>
                    <span className="truncate">{prop.address}</span>
                  </p>
                )}
              </div>

              {/* Financial & Tenant Details */}
              <div className="px-5 py-3.5 bg-slate-950/50 border-y border-slate-800 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs text-slate-500">Renta mensual:</span>
                  <PropertyRentValue
                    property={prop}
                    linked={prop.linkedPropertyId ? properties.find((item) => item.id === prop.linkedPropertyId) : undefined}
                    properties={properties}
                    year={currentYear}
                    month={currentMonth}
                  />
                </div>

                {(() => {
                  const paymentStatus = paymentStatusByProperty.get(prop.id)
                  if (isLinkedWithoutRent(prop, today)) return <div className="mt-2 rounded-lg border border-teal-900 bg-teal-950/40 px-3 py-2 text-xs text-teal-200">🔗 Cobros y atrasos gestionados en el inmueble asociado</div>
                  if (paymentStatus?.arrearsCount) return <div className="mt-2 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-200"><strong>⚠ ATRASOS · {pluralCount(paymentStatus.arrearsCount, 'mes', 'meses')}</strong><span className="ml-2">{money.formatEuro(paymentStatus.arrearsAmount)} pendiente</span></div>
                  if (prop.status !== 'rented') return null
                  if (paymentStatus && !paymentStatus.currentApplicable) return <div className="mt-2 rounded-lg border border-slate-700 bg-slate-950/50 px-3 py-2 text-xs text-slate-400">Alquiler no iniciado hasta {prop.rentStartMonth}</div>
                  if (paymentStatus?.currentPaid) return <div className="mt-2 rounded-lg border border-emerald-900 bg-emerald-950/50 px-3 py-2 text-xs text-emerald-200">✓ Cobro de este mes registrado: {money.formatEuro(paymentStatus.collected)}</div>
                  if ((paymentStatus?.collected ?? 0) > 0) return <div className="mt-2 rounded-lg border border-red-900 bg-red-950/40 px-3 py-2 text-xs text-red-200">◒ Cobro parcial este mes: {money.formatEuro(paymentStatus?.collected)} · faltan {money.formatEuro(paymentStatus?.currentPending ?? 0)}</div>
                  return <div className="mt-2 rounded-lg border border-amber-900 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">◷ Cobro de {currentMonthLabel} pendiente · mes en curso</div>
                })()}

                {tenantNamesFor(prop).length > 0 && prop.status === 'rented' && (
                  <div className="flex items-center justify-between text-xs pt-1 border-t border-slate-800/70">
                    <span className="text-slate-500">Inquilino:</span>
                    <span className="font-medium text-slate-200 truncate ml-2">
                      {tenantNamesFor(prop).join(', ')}
                    </span>
                  </div>
                )}

                {(recurringAverageByProperty.get(prop.id) ?? 0) > 0 && (
                  <div className="flex items-baseline justify-between text-xs">
                    <span className="text-slate-500">Gastos periódicos:</span>
                    <span className="font-medium text-slate-400">
                      {money.formatEuro(recurringAverageByProperty.get(prop.id) ?? 0)}/mes
                    </span>
                  </div>
                )}

                {prop.currentValue !== undefined && prop.currentValue > 0 && (
                  <div className="flex items-baseline justify-between text-xs pt-1 border-t border-slate-800/70">
                    <span className="text-slate-400">Valor tasación:</span>
                    <span className="font-medium text-slate-300">
                      {money.formatEuro(prop.currentValue)}
                    </span>
                  </div>
                )}
              </div>

              {/* Card Footer Actions */}
              <div className="p-3.5 px-5 flex items-center justify-between bg-slate-950/60 border-t border-slate-800">
                <span className="text-[11px] text-slate-500 font-mono">
                  {prop.cadastralReference ? `Ref: ${prop.cadastralReference.slice(0, 8)}…` : ''}
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={(event) => { event.stopPropagation(); handleOpenEditModal(prop) }}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition"
                  >
                    Editar
                  </button>
                  <button
                    onClick={(event) => { event.stopPropagation(); setPropertyToDelete(prop) }}
                    title="Mover a la papelera"
                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-400 hover:bg-red-950/50 transition"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={1.75}
                        d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
                      />
                    </svg>
                  </button>
                </div>
              </div>
            </div>
                ))}
              </div>
              )}
            </section>
          ))}
        </div>
      )}

      </> : overview === 'rentals' ? <RentPaymentsOverview properties={properties} /> : overview === 'expenses' ? <PropertyExpensesOverview properties={properties} /> : overview === 'fiscal' ? <TaxOverview properties={properties} /> : <TenantsPage embedded />}

      {/* Property Modal (Create / Edit) */}
      <PropertyModal
        isOpen={isModalOpen}
        propertyToEdit={editingProperty}
        properties={properties}
        owners={owners.map((owner) => owner.name)}
        defaultOwner={defaultOwner}
        onClose={() => setIsModalOpen(false)}
        onSaved={() => {}}
      />

      {/* Safe Delete Confirmation Modal (Protección "a prueba de fallos") */}
      <ConfirmModal
        isOpen={propertyToDelete !== null}
        title="¿Mover este inmueble a la papelera?"
        message={`«${propertyToDelete?.name}» y sus gastos, cobros y gastos periódicos se guardarán 30 días en la papelera. Los contratos y sus PDFs se conservan siempre.`}
        confirmWord="BORRAR"
        confirmButtonText="Mover a papelera"
        isDestructive={true}
        isLoading={isDeleting}
        onConfirm={handleConfirmDelete}
        onClose={() => setPropertyToDelete(null)}
      />
    </div>
  )
}
