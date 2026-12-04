import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import type { AssetItem, Owner, Property, RecurringExpenseSchedule } from '@/types'
import { subscribeToProperties } from '@/features/properties/propertiesService'
import { subscribeToAssets } from '@/features/collections/assetsService'
import { subscribeToAllRecurringExpenseSchedules } from '@/features/properties/recurringExpensesService'
import { useMoney } from '@/features/privacy/money'
import { usePrivacy } from '@/features/privacy/PrivacyProvider'
import { useToast } from '@/components/ui/ToastProvider'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import ConfirmModal from '@/components/ui/ConfirmModal'
import { useOwners } from './OwnerProvider'
import { buildOwnerSummaries, type OwnerSummary } from './ownerSummary'
import { createOwner, deleteOwner, renameOwner } from './ownersService'

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

function ownerHref(base: string, name: string): string {
  return `${base}?propietario=${encodeURIComponent(name)}`
}

export default function OwnersPage() {
  const money = useMoney()
  const { incognito } = usePrivacy()
  const toast = useToast()
  const { owners, resolveName, loading: ownersLoading } = useOwners()
  const [properties, setProperties] = useState<Property[]>([])
  const [assets, setAssets] = useState<AssetItem[]>([])
  const [schedules, setSchedules] = useState<RecurringExpenseSchedule[]>([])
  const [propertiesReady, setPropertiesReady] = useState(false)
  const [assetsReady, setAssetsReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editingOwner, setEditingOwner] = useState<Owner | null>(null)
  const [isCreating, setIsCreating] = useState(false)
  const [deletingOwner, setDeletingOwner] = useState<OwnerSummary | null>(null)
  const [isDeleting, setIsDeleting] = useState(false)

  useEffect(() => subscribeToProperties(
    (items) => { setProperties(items); setPropertiesReady(true) },
    (loadError) => { setError(loadError.message); setPropertiesReady(true) },
  ), [])
  useEffect(() => subscribeToAssets(
    (items) => { setAssets(items); setAssetsReady(true) },
    (loadError) => { setError(loadError.message); setAssetsReady(true) },
  ), [])
  useEffect(() => subscribeToAllRecurringExpenseSchedules(
    setSchedules,
    (loadError) => setError(loadError.message),
  ), [])

  const loading = ownersLoading || !propertiesReady || !assetsReady
  const summaries = useMemo(
    () => buildOwnerSummaries({ owners, properties, assets, schedules, resolve: resolveName }),
    [owners, properties, assets, schedules, resolveName],
  )

  const totals = useMemo(() => summaries.reduce((total, summary) => ({
    properties: total.properties + summary.propertyCount,
    assets: total.assets + summary.assetCount,
    propertyValue: total.propertyValue + summary.propertyValue,
    assetValue: total.assetValue + summary.assetValue,
    totalValue: total.totalValue + summary.totalValue,
  }), { properties: 0, assets: 0, propertyValue: 0, assetValue: 0, totalValue: 0 }), [summaries])

  const maxValue = Math.max(1, ...summaries.map((summary) => summary.totalValue))

  const handleSaved = (message: string) => {
    setEditingOwner(null)
    setIsCreating(false)
    toast.showToast(message, { kind: 'success' })
  }

  const handleDelete = async () => {
    if (!deletingOwner) return
    setIsDeleting(true)
    try {
      await deleteOwner(deletingOwner.id)
      toast.showToast(`Propietario «${deletingOwner.name}» eliminado.`, { kind: 'success' })
      setDeletingOwner(null)
    } catch (deleteError: any) {
      console.error(deleteError)
      toast.showToast(deleteError?.message || 'No se pudo eliminar el propietario.', { kind: 'error' })
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-100">Propietarios</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Resumen del patrimonio por titular. Cada tarjeta abre su sección con el filtro aplicado.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300">
            {summaries.length} propietario{summaries.length === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white transition hover:bg-teal-600"
          >
            + Nuevo propietario
          </button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-800 bg-amber-950/50 p-4 text-sm text-amber-200">
          No se pudieron cargar todos los datos: <span className="font-mono text-[11px]">{error}</span>
        </div>
      )}

      {loading ? (
        <div className="py-20 text-center">
          <div className="mx-auto mb-3 h-8 w-8 animate-spin rounded-full border-3 border-teal-700 border-t-transparent" />
          <p className="text-sm text-slate-400">Cargando propietarios…</p>
        </div>
      ) : summaries.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700 bg-slate-900 p-12 text-center">
          <p className="text-4xl" aria-hidden="true">👥</p>
          <h3 className="mt-3 text-lg font-bold text-slate-100">Todavía no hay propietarios</h3>
          <p className="mt-1 text-sm text-slate-400">
            Crea un propietario o añade un inmueble o un bien: aparecerá aquí automáticamente.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={() => setIsCreating(true)} className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600">Nuevo propietario</button>
            <Link to="/inmuebles" className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800">Abrir Inmuebles</Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Propietarios</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{summaries.length}</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Inmuebles</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{totals.properties}</p>
              <p className="mt-1 text-xs text-slate-400">{money.formatEuro(totals.propertyValue)}</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Bienes</p>
              <p className="mt-2 text-2xl font-bold text-slate-100">{totals.assets}</p>
              <p className="mt-1 text-xs text-slate-400">{money.formatEuro(totals.assetValue)}</p>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-4">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Patrimonio total</p>
              <p className="mt-2 text-2xl font-bold text-emerald-400">{money.formatEuro(totals.totalValue)}</p>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-800 bg-slate-900 p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-100">Patrimonio por propietario</h3>
                <p className="mt-1 text-xs text-slate-400">Valor estimado de inmuebles y bienes.</p>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Inmuebles</span>
                <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-teal-400" /> Bienes</span>
              </div>
            </div>
            {incognito ? (
              <p className="mt-5 rounded-xl border border-amber-900/60 bg-amber-950/30 p-4 text-xs text-amber-200">
                Las gráficas de patrimonio se ocultan mientras el modo incógnito está activo.
              </p>
            ) : (
              <div className="mt-5 space-y-3">
                {summaries.map((summary) => (
                  <div key={summary.id} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3">
                    <span className="truncate text-xs font-semibold text-slate-300" title={summary.name}>{summary.name}</span>
                    <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
                      <div className="h-full bg-emerald-500" style={{ width: `${(summary.propertyValue / maxValue) * 100}%` }} />
                      <div className="h-full bg-teal-400" style={{ width: `${(summary.assetValue / maxValue) * 100}%` }} />
                    </div>
                    <span className="text-xs font-semibold text-slate-300">{money.formatEuro(summary.totalValue)}</span>
                  </div>
                ))}
              </div>
            )}
          </section>

          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {summaries.map((summary) => {
              const owner = owners.find((item) => item.id === summary.id)
              return (
                <OwnerCard
                  key={summary.id}
                  summary={summary}
                  onEdit={owner ? () => setEditingOwner(owner) : undefined}
                  onDelete={owner ? () => setDeletingOwner(summary) : undefined}
                />
              )
            })}
          </div>
        </>
      )}

      {(isCreating || editingOwner) && (
        <OwnerFormModal
          owner={editingOwner}
          onClose={() => { setIsCreating(false); setEditingOwner(null) }}
          onSaved={handleSaved}
        />
      )}

      <ConfirmModal
        isOpen={Boolean(deletingOwner)}
        title="Eliminar propietario"
        message={deletingOwner
          ? deletingOwner.propertyCount + deletingOwner.assetCount > 0
            ? `«${deletingOwner.name}» todavía tiene ${deletingOwner.propertyCount} inmueble(s) y ${deletingOwner.assetCount} bien(es). Reasígnalos a otro propietario antes de eliminarlo.`
            : `Se eliminará «${deletingOwner.name}». Esta acción no se puede deshacer.`
          : ''}
        confirmButtonText="Eliminar"
        isLoading={isDeleting}
        onConfirm={() => void handleDelete()}
        onClose={() => { if (!isDeleting) setDeletingOwner(null) }}
      />
    </div>
  )
}

function OwnerCard({ summary, onEdit, onDelete }: { summary: OwnerSummary; onEdit?: () => void; onDelete?: () => void }) {
  const money = useMoney()
  const canDelete = summary.propertyCount + summary.assetCount === 0
  return (
    <article className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900 shadow-sm">
      <header className="flex items-start justify-between gap-3 border-b border-slate-800 p-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-teal-950 text-sm font-bold text-teal-200 ring-1 ring-teal-900">
            {initials(summary.name)}
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-base font-bold text-slate-100" title={summary.name}>{summary.name}</h3>
            <p className="mt-0.5 text-xs text-slate-400">{money.formatEuro(summary.totalValue)} en patrimonio</p>
          </div>
        </div>
        <div className="flex items-center gap-1">
          {onEdit && (
            <button
              type="button"
              onClick={onEdit}
              aria-label={`Renombrar propietario ${summary.name}`}
              title="Renombrar propietario"
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-teal-600 hover:text-teal-200"
            >
              ✎
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={onDelete}
              disabled={!canDelete}
              aria-label={`Eliminar propietario ${summary.name}`}
              title={canDelete ? 'Eliminar propietario' : 'Reasigna sus inmuebles y bienes para poder eliminarlo'}
              className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-red-700 hover:text-red-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              🗑
            </button>
          )}
        </div>
      </header>

      <div className="grid flex-1 gap-3 p-4 sm:grid-cols-2">
        <Link
          to={ownerHref('/inmuebles', summary.name)}
          className="group flex flex-col rounded-xl border border-slate-700 bg-slate-950/60 p-4 transition hover:border-emerald-700 hover:bg-slate-950"
        >
          <span className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">🏠 Inmuebles</span>
            <span className="text-lg font-bold text-slate-100">{summary.propertyCount}</span>
          </span>
          <span className="mt-2 text-xs text-slate-400">{summary.rentedCount} alquilado(s) · {money.formatEuro(summary.monthlyRent)}/mes</span>
          <span className="mt-1 text-[11px] text-slate-500">Neto {money.formatEuro(summary.netMonthly)}/mes · {money.formatEuro(summary.propertyValue)}</span>
          <span className="mt-auto pt-3 text-[11px] font-semibold text-emerald-300 group-hover:text-emerald-200">Ver inmuebles →</span>
        </Link>

        <Link
          to={ownerHref('/bienes/categoria/todos', summary.name)}
          className="group flex flex-col rounded-xl border border-slate-700 bg-slate-950/60 p-4 transition hover:border-teal-700 hover:bg-slate-950"
        >
          <span className="flex items-start justify-between gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">🪙 Bienes</span>
            <span className="text-lg font-bold text-slate-100">{summary.assetCount}</span>
          </span>
          <span className="mt-2 text-xs text-slate-400">Valoración {money.formatEuro(summary.assetValue)}</span>
          <span className="mt-1 text-[11px] text-slate-500">{summary.assetCount === 1 ? '1 pieza' : `${summary.assetCount} piezas`}</span>
          <span className="mt-auto pt-3 text-[11px] font-semibold text-teal-300 group-hover:text-teal-200">Ver bienes →</span>
        </Link>
      </div>
    </article>
  )
}

function OwnerFormModal({
  owner,
  onClose,
  onSaved,
}: {
  owner: Owner | null
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [name, setName] = useState(owner?.name ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const trapRef = useFocusTrap<HTMLDivElement>(true, () => { if (!saving) onClose() })
  const isEditing = Boolean(owner)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const trimmed = name.trim()
    if (!trimmed) {
      setError('Escribe un nombre.')
      return
    }
    setSaving(true)
    setError('')
    try {
      if (owner) {
        await renameOwner(owner.id, trimmed)
        onSaved(`Propietario renombrado a «${trimmed}».`)
      } else {
        await createOwner(trimmed)
        onSaved(`Propietario «${trimmed}» creado.`)
      }
    } catch (saveError: any) {
      console.error(saveError)
      setError(saveError?.message || 'No se pudo guardar el propietario.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose() }}>
      <div
        ref={trapRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="owner-form-title"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
      >
        <h3 id="owner-form-title" className="text-lg font-bold text-slate-100">
          {isEditing ? 'Renombrar propietario' : 'Nuevo propietario'}
        </h3>
        <p className="mt-1 text-sm text-slate-400">
          {isEditing
            ? 'El nombre se guarda en la ficha del propietario; sus inmuebles y bienes no se modifican.'
            : 'El propietario se guarda como entidad y podrás asignarle inmuebles y bienes.'}
        </p>
        <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">Nombre</span>
            <input
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={saving}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2.5 text-sm text-slate-100 placeholder:text-slate-600 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/30"
              placeholder="Nombre del propietario"
            />
          </label>
          {error && <p className="rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-xs text-red-200">{error}</p>}
          <div className="flex justify-end gap-2 border-t border-slate-800 pt-4">
            <button type="button" onClick={onClose} disabled={saving} className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50">
              Cancelar
            </button>
            <button type="submit" disabled={saving || !name.trim() || (isEditing && name.trim() === owner?.name)} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600 disabled:bg-slate-700">
              {saving ? 'Guardando…' : isEditing ? 'Guardar nombre' : 'Crear propietario'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
