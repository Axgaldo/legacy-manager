import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { AssetItem, Property, RecurringExpenseSchedule } from '@/types'
import { subscribeToProperties } from '@/features/properties/propertiesService'
import { subscribeToAssets } from '@/features/collections/assetsService'
import { subscribeToAllRecurringExpenseSchedules } from '@/features/properties/recurringExpensesService'
import { useMoney } from '@/features/privacy/money'
import { usePrivacy } from '@/features/privacy/PrivacyProvider'
import { useToast } from '@/components/ui/ToastProvider'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { buildOwnerSummaries, type OwnerSummary } from './ownerSummary'
import { renameOwner, type RenameOwnerResult } from './ownersService'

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
  const [properties, setProperties] = useState<Property[]>([])
  const [assets, setAssets] = useState<AssetItem[]>([])
  const [schedules, setSchedules] = useState<RecurringExpenseSchedule[]>([])
  const [propertiesReady, setPropertiesReady] = useState(false)
  const [assetsReady, setAssetsReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [editingOwner, setEditingOwner] = useState<string | null>(null)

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

  const loading = !propertiesReady || !assetsReady
  const summaries = useMemo(
    () => buildOwnerSummaries({ properties, assets, schedules }),
    [properties, assets, schedules],
  )

  const totals = useMemo(() => summaries.reduce((total, summary) => ({
    properties: total.properties + summary.propertyCount,
    assets: total.assets + summary.assetCount,
    propertyValue: total.propertyValue + summary.propertyValue,
    assetValue: total.assetValue + summary.assetValue,
    totalValue: total.totalValue + summary.totalValue,
  }), { properties: 0, assets: 0, propertyValue: 0, assetValue: 0, totalValue: 0 }), [summaries])

  const maxValue = Math.max(1, ...summaries.map((summary) => summary.totalValue))

  const handleRenamed = (result: RenameOwnerResult, newName: string) => {
    setEditingOwner(null)
    const total = result.properties + result.assets
    if (!total) {
      toast.showToast('No había inmuebles ni bienes con ese propietario.', { kind: 'info' })
      return
    }
    toast.showToast(
      `Propietario renombrado a «${newName}» en ${result.properties} inmueble(s) y ${result.assets} bien(es).`,
      { kind: 'success' },
    )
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
        <span className="self-start rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300">
          {summaries.length} propietario{summaries.length === 1 ? '' : 's'}
        </span>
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
            Añade un inmueble o un bien y su propietario aparecerá aquí automáticamente.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            <Link to="/inmuebles" className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600">Abrir Inmuebles</Link>
            <Link to="/bienes" className="rounded-xl border border-slate-700 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-slate-800">Abrir Bienes</Link>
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
                  <div key={summary.name} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_auto] items-center gap-3">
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
            {summaries.map((summary) => (
              <OwnerCard
                key={summary.name}
                summary={summary}
                onEdit={() => setEditingOwner(summary.name)}
              />
            ))}
          </div>
        </>
      )}

      {editingOwner && (
        <OwnerRenameModal
          owner={editingOwner}
          onClose={() => setEditingOwner(null)}
          onSaved={handleRenamed}
        />
      )}
    </div>
  )
}

function OwnerCard({ summary, onEdit }: { summary: OwnerSummary; onEdit: () => void }) {
  const money = useMoney()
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
        <button
          type="button"
          onClick={onEdit}
          aria-label={`Renombrar propietario ${summary.name}`}
          title="Renombrar propietario"
          className="rounded-lg border border-slate-700 px-2.5 py-1.5 text-xs text-slate-300 transition hover:border-teal-600 hover:text-teal-200"
        >
          ✎
        </button>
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

function OwnerRenameModal({
  owner,
  onClose,
  onSaved,
}: {
  owner: string
  onClose: () => void
  onSaved: (result: RenameOwnerResult, newName: string) => void
}) {
  const [name, setName] = useState(owner)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const trapRef = useFocusTrap<HTMLDivElement>(true, () => { if (!saving) onClose() })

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
      const result = await renameOwner(owner, trimmed)
      onSaved(result, trimmed)
    } catch (renameError: any) {
      console.error(renameError)
      setError(renameError?.message || 'No se pudo renombrar el propietario.')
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
        aria-labelledby="owner-rename-title"
        className="w-full max-w-md rounded-2xl border border-slate-700 bg-slate-900 p-6 shadow-2xl"
      >
        <h3 id="owner-rename-title" className="text-lg font-bold text-slate-100">Renombrar propietario</h3>
        <p className="mt-1 text-sm text-slate-400">
          Se cambiará el nombre en todos los inmuebles y bienes de «{owner}». Si ya existe otro propietario con ese nombre, se fusionarán.
        </p>
        <form onSubmit={(event) => void submit(event)} className="mt-4 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-xs font-semibold uppercase tracking-wider text-slate-400">Nuevo nombre</span>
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
            <button type="submit" disabled={saving || !name.trim() || name.trim() === owner} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600 disabled:bg-slate-700">
              {saving ? 'Guardando…' : 'Guardar nombre'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
