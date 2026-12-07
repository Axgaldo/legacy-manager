import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useMoney } from '@/features/privacy/money'
import { usePrivacy } from '@/features/privacy/PrivacyProvider'
import { useToast } from '@/components/ui/ToastProvider'
import ConfirmModal from '@/components/ui/ConfirmModal'
import OwnerFormModal from './OwnerFormModal'
import { useOwners } from './OwnerProvider'
import { useOwnerPortfolio } from './useOwnerPortfolio'
import { deleteOwner } from './ownersService'
import type { OwnerSummary } from './ownerSummary'

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

function ownerFilterHref(base: string, name: string): string {
  const params = new URLSearchParams({ propietario: name })
  // El listado de Inmuebles abre en «Alquilados» por defecto; desde la ficha
  // del propietario interesa ver todo su patrimonio, también vacíos y propios.
  if (base.startsWith('/inmuebles')) params.set('estado', 'todos')
  return `${base}?${params.toString()}`
}

const EMPTY_SUMMARY: Omit<OwnerSummary, 'id' | 'name'> = {
  propertyCount: 0,
  rentedCount: 0,
  monthlyRent: 0,
  monthlyExpenses: 0,
  netMonthly: 0,
  propertyValue: 0,
  assetCount: 0,
  assetValue: 0,
  totalValue: 0,
}

export default function OwnerDetailPage() {
  const { ownerId } = useParams<{ ownerId: string }>()
  const navigate = useNavigate()
  const money = useMoney()
  const { incognito } = usePrivacy()
  const toast = useToast()
  const { owners } = useOwners()
  const { summaries, loading, error } = useOwnerPortfolio()
  const [editing, setEditing] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  const owner = owners.find((item) => item.id === ownerId)
  const summary = useMemo(
    () => summaries.find((item) => item.id === ownerId),
    [summaries, ownerId],
  )
  const data = summary ?? { id: ownerId ?? '', name: owner?.name ?? '', ...EMPTY_SUMMARY }
  const canDelete = data.propertyCount + data.assetCount === 0
  const rentShare = Math.max(1, data.monthlyRent)
  const expenseShare = Math.max(1, data.monthlyExpenses)
  const flowMax = Math.max(rentShare, expenseShare)

  const handleDelete = async () => {
    if (!owner) return
    setIsDeleting(true)
    try {
      await deleteOwner(owner.id)
      toast.showToast(`Propietario «${owner.name}» eliminado.`, { kind: 'success' })
      navigate('/propietarios', { replace: true })
    } catch (deleteError: any) {
      console.error(deleteError)
      toast.showToast(deleteError?.message || 'No se pudo eliminar el propietario.', { kind: 'error' })
      setConfirmingDelete(false)
    } finally {
      setIsDeleting(false)
    }
  }

  if (loading && !owner) {
    return (
      <div className="py-20 text-center">
        <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-3 border-teal-700 border-t-transparent" />
        <p className="text-sm text-slate-400">Cargando propietario…</p>
      </div>
    )
  }

  if (!owner) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-slate-800 bg-slate-900 p-10 text-center">
        <p className="text-4xl" aria-hidden="true">👥</p>
        <h2 className="mt-3 text-lg font-bold text-slate-100">Propietario no encontrado</h2>
        <p className="mt-1 text-sm text-slate-400">Puede que se haya eliminado o que el enlace ya no exista.</p>
        <Link to="/propietarios" className="mt-5 inline-flex rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600">
          Volver a Propietarios
        </Link>
      </div>
    )
  }

  return (
    <div className="space-y-7">
      <Link to="/propietarios" className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 transition hover:text-teal-300">
        ← Propietarios
      </Link>

      {error && (
        <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-4 text-sm text-amber-200">
          No se pudieron cargar todos los datos: <span className="font-mono text-[11px]">{error}</span>
        </div>
      )}

      <header className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-teal-950 text-base font-bold text-teal-200 ring-1 ring-teal-900">
            {initials(owner.name)}
          </span>
          <div className="min-w-0">
            <h1 className="truncate text-2xl font-bold tracking-tight text-slate-100" title={owner.name}>{owner.name}</h1>
            <p className="mt-1 text-sm text-slate-400">
              {data.propertyCount} inmueble{data.propertyCount === 1 ? '' : 's'} · {data.assetCount} bien{data.assetCount === 1 ? '' : 'es'}
            </p>
            {owner.notes && <p className="mt-2 max-w-2xl text-sm text-slate-300">{owner.notes}</p>}
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 transition hover:border-teal-600 hover:text-teal-200"
          >
            ✎ Editar
          </button>
          <button
            type="button"
            onClick={() => setConfirmingDelete(true)}
            disabled={!canDelete}
            title={canDelete ? 'Eliminar propietario' : 'Reasigna sus inmuebles y bienes para poder eliminarlo'}
            className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-red-700 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
          >
            🗑 Eliminar
          </button>
        </div>
      </header>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Inmuebles</p>
          <p className="mt-2 text-2xl font-bold text-slate-100">{data.propertyCount}</p>
          <p className="mt-1 text-xs text-slate-400">{money.formatEuro(data.propertyValue)} · {data.rentedCount} alquilado{data.rentedCount === 1 ? '' : 's'}</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bienes</p>
          <p className="mt-2 text-2xl font-bold text-slate-100">{data.assetCount}</p>
          <p className="mt-1 text-xs text-slate-400">{money.formatEuro(data.assetValue)} en valoración</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Neto mensual</p>
          <p className={`mt-2 text-2xl font-bold ${data.netMonthly >= 0 ? 'text-emerald-400' : 'text-red-400'}`}>{money.formatEuro(data.netMonthly)}</p>
          <p className="mt-1 text-xs text-slate-400">Renta {money.formatEuro(data.monthlyRent)} · Gastos {money.formatEuro(data.monthlyExpenses)}</p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Patrimonio total</p>
          <p className="mt-2 text-2xl font-bold text-emerald-400">{money.formatEuro(data.totalValue)}</p>
          <p className="mt-1 text-xs text-slate-400">Inmuebles + bienes</p>
        </div>
      </div>

      {incognito ? (
        <p className="rounded-2xl border border-amber-900/60 bg-amber-950/30 p-4 text-xs text-amber-200">
          Las gráficas se ocultan mientras el modo incógnito está activo.
        </p>
      ) : (
        <div className="grid gap-5 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-slate-100">Composición del patrimonio</h2>
                <p className="mt-1 text-xs text-slate-400">Valor estimado de inmuebles y bienes.</p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Inmuebles</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-teal-400" /> Bienes</span>
              </div>
            </div>
            {data.totalValue > 0 ? (
              <>
                <div className="mt-5 flex h-4 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full bg-emerald-500" style={{ width: `${(data.propertyValue / data.totalValue) * 100}%` }} />
                  <div className="h-full bg-teal-400" style={{ width: `${(data.assetValue / data.totalValue) * 100}%` }} />
                </div>
                <div className="mt-3 flex flex-wrap justify-between gap-2 text-xs text-slate-300">
                  <span>{money.formatEuro(data.propertyValue)} en inmuebles</span>
                  <span>{money.formatEuro(data.assetValue)} en bienes</span>
                </div>
              </>
            ) : (
              <p className="mt-5 text-sm text-slate-500">Sin valoraciones registradas todavía.</p>
            )}
          </section>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <h2 className="text-base font-bold text-slate-100">Flujo mensual</h2>
            <p className="mt-1 text-xs text-slate-400">Renta de los inmuebles alquilados frente a gastos periódicos.</p>
            <div className="mt-5 space-y-4">
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-emerald-300">Ingresos</span>
                  <span className="text-slate-300">{money.formatEuro(data.monthlyRent)}/mes</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-emerald-500" style={{ width: `${(data.monthlyRent / flowMax) * 100}%` }} />
                </div>
              </div>
              <div>
                <div className="mb-1.5 flex items-center justify-between text-xs">
                  <span className="font-semibold text-amber-300">Gastos periódicos</span>
                  <span className="text-slate-300">{money.formatEuro(data.monthlyExpenses)}/mes</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-800">
                  <div className="h-full rounded-full bg-amber-500" style={{ width: `${(data.monthlyExpenses / flowMax) * 100}%` }} />
                </div>
              </div>
            </div>
          </section>
        </div>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <Link
          to={ownerFilterHref('/inmuebles', owner.name)}
          className="group flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-emerald-700 hover:bg-slate-900/80 focus:outline-none focus:ring-2 focus:ring-emerald-500"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="text-3xl" aria-hidden="true">🏠</span>
            <span className="text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-emerald-300" aria-hidden="true">→</span>
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-100">Inmuebles</h2>
          <p className="mt-1 text-3xl font-bold text-emerald-400">{data.propertyCount}</p>
          <p className="mt-2 text-sm text-slate-400">
            {money.formatEuro(data.propertyValue)} en valor estimado · {data.rentedCount} alquilado{data.rentedCount === 1 ? '' : 's'}
          </p>
        </Link>

        <Link
          to={ownerFilterHref('/bienes/categoria/todos', owner.name)}
          className="group flex flex-col rounded-2xl border border-slate-800 bg-slate-900 p-6 transition hover:border-teal-700 hover:bg-slate-900/80 focus:outline-none focus:ring-2 focus:ring-teal-500"
        >
          <div className="flex items-start justify-between gap-3">
            <span className="text-3xl" aria-hidden="true">🪙</span>
            <span className="text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-teal-300" aria-hidden="true">→</span>
          </div>
          <h2 className="mt-4 text-lg font-bold text-slate-100">Bienes</h2>
          <p className="mt-1 text-3xl font-bold text-teal-300">{data.assetCount}</p>
          <p className="mt-2 text-sm text-slate-400">
            {money.formatEuro(data.assetValue)} en valoración
          </p>
        </Link>
      </div>

      {editing && (
        <OwnerFormModal
          owner={owner}
          onClose={() => setEditing(false)}
          onSaved={(message) => { setEditing(false); toast.showToast(message, { kind: 'success' }) }}
        />
      )}

      <ConfirmModal
        isOpen={confirmingDelete}
        title="Eliminar propietario"
        message={canDelete
          ? `Se eliminará «${owner.name}». Esta acción no se puede deshacer.`
          : `«${owner.name}» todavía tiene ${data.propertyCount} inmueble(s) y ${data.assetCount} bien(es). Reasígnalos a otro propietario antes de eliminarlo.`}
        confirmButtonText="Eliminar"
        isLoading={isDeleting}
        onConfirm={() => void handleDelete()}
        onClose={() => { if (!isDeleting) setConfirmingDelete(false) }}
      />
    </div>
  )
}
