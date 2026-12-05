import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useToast } from '@/components/ui/ToastProvider'
import { useOwners } from './OwnerProvider'
import OwnerFormModal from './OwnerFormModal'
import { useOwnerPortfolio } from './useOwnerPortfolio'
import type { OwnerSummary } from './ownerSummary'

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('') || '?'
}

export default function OwnersPage() {
  const toast = useToast()
  const { owners } = useOwners()
  const { summaries, loading, error } = useOwnerPortfolio()
  const [isCreating, setIsCreating] = useState(false)

  const summaryById = useMemo(
    () => new Map(summaries.map((summary) => [summary.id, summary])),
    [summaries],
  )

  return (
    <div className="space-y-7">
      <div className="flex flex-col gap-4 pb-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-100">Propietarios</h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Elige un titular para ver su patrimonio, sus inmuebles y sus bienes.
          </p>
        </div>
        <div className="flex items-center gap-2 self-start">
          <span className="rounded-full border border-slate-700 bg-slate-900 px-3 py-1 text-xs font-semibold text-slate-300">
            {owners.length} propietario{owners.length === 1 ? '' : 's'}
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
      ) : owners.length === 0 ? (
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
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 wide:grid-cols-4">
          {owners.map((owner) => {
            const summary = summaryById.get(owner.id)
            return <OwnerCard key={owner.id} ownerId={owner.id} name={owner.name} summary={summary} />
          })}
        </div>
      )}

      {isCreating && (
        <OwnerFormModal
          owner={null}
          onClose={() => setIsCreating(false)}
          onSaved={(message) => { setIsCreating(false); toast.showToast(message, { kind: 'success' }) }}
        />
      )}
    </div>
  )
}

function OwnerCard({ ownerId, name, summary }: { ownerId: string; name: string; summary?: OwnerSummary }) {
  const propertyCount = summary?.propertyCount ?? 0
  const assetCount = summary?.assetCount ?? 0
  return (
    <Link
      to={`/propietarios/${encodeURIComponent(ownerId)}`}
      className="group flex items-center gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 shadow-sm transition hover:border-teal-600 hover:bg-slate-900/80 focus:outline-none focus:ring-2 focus:ring-teal-500"
    >
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-teal-950 text-sm font-bold text-teal-200 ring-1 ring-teal-900">
        {initials(name)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold text-slate-100" title={name}>{name}</span>
        <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px] font-semibold">
          <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
            🏠 {propertyCount} inmueble{propertyCount === 1 ? '' : 's'}
          </span>
          <span className="rounded-full border border-slate-700 bg-slate-950 px-2 py-0.5 text-slate-300">
            🪙 {assetCount} bien{assetCount === 1 ? '' : 'es'}
          </span>
        </span>
      </span>
      <span className="shrink-0 text-slate-500 transition group-hover:translate-x-0.5 group-hover:text-teal-300" aria-hidden="true">→</span>
    </Link>
  )
}
