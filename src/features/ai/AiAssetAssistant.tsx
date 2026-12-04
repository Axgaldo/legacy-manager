import { useState } from 'react'
import type { AssetCategory } from '@/types'
import { useMoney } from '@/features/privacy/money'
import { useToast } from '@/components/ui/ToastProvider'
import { assistAsset, isAiEnabled } from './aiService'
import type { AiFieldSuggestion, AiMarketValue, AiUsage } from './types'

/**
 * Asistente opcional dentro de la ficha de un bien. No se muestra si la build
 * no tiene configurada la URL del Worker.
 */
export default function AiAssetAssistant({
  category,
  numismaticaType,
  photos,
  hasExistingValue,
  buildDetails,
  onApplyFields,
  onApplyValue,
  existingTags,
  onAddSuggestedTag,
}: {
  category: AssetCategory
  numismaticaType: 'moneda' | 'medalla'
  photos: string[]
  hasExistingValue: boolean
  buildDetails: () => string
  onApplyFields: (fields: AiFieldSuggestion[]) => number
  onApplyValue: (value: AiMarketValue) => void
  existingTags: string[]
  onAddSuggestedTag: (tag: string) => void
}) {
  const money = useMoney()
  const toast = useToast()
  const [analyzing, setAnalyzing] = useState(false)
  const [error, setError] = useState('')
  const [appliedCount, setAppliedCount] = useState<number | null>(null)
  const [valueResult, setValueResult] = useState<AiMarketValue | null>(null)
  const [valueApplied, setValueApplied] = useState(false)
  const [valueNote, setValueNote] = useState('')
  const [suggestedTags, setSuggestedTags] = useState<string[]>([])
  const [usage, setUsage] = useState<AiUsage | null>(null)

  if (!isAiEnabled()) return null

  const handleAssist = async () => {
    if (!photos.length) {
      setError('Añade al menos una foto para que la IA pueda analizarla.')
      return
    }
    setAnalyzing(true)
    setError('')
    setAppliedCount(null)
    setValueResult(null)
    setValueApplied(false)
    setValueNote('')
    setSuggestedTags([])
    try {
      const { result, usage: nextUsage } = await assistAsset({
        category,
        numismaticaType,
        photos,
        details: buildDetails(),
        estimateValue: !hasExistingValue,
      })
      setUsage(nextUsage)
      const applied = onApplyFields(result.fields)
      setAppliedCount(applied)

      const tags = category === 'numismatica' ? [] : collectSuggestedTags(result.fields, existingTags)
      setSuggestedTags(tags)

      if (result.value && result.value.amount > 0) {
        setValueResult(result.value)
        if (!hasExistingValue) {
          onApplyValue(result.value)
          setValueApplied(true)
        }
      } else if (!hasExistingValue) {
        setValueNote('No se encontraron comparables suficientes para estimar el valor.')
      }

      if (applied > 0 && result.value && !hasExistingValue) {
        toast.showToast(`IA completó ${applied} campo(s) y estimó el valor de mercado. Revisa los datos.`, { kind: 'success' })
      } else if (applied > 0) {
        toast.showToast(`IA completó ${applied} campo(s). Revisa los datos antes de guardar.`, { kind: 'success' })
      } else if (tags.length > 0) {
        toast.showToast('IA sugiere etiquetas. Pulsa las que quieras añadir.', { kind: 'info' })
      } else {
        toast.showToast('La IA no encontró datos nuevos que aplicar.', { kind: 'info' })
      }
    } catch (assistError) {
      setError(assistError instanceof Error ? assistError.message : 'No se pudo analizar la imagen.')
    } finally {
      setAnalyzing(false)
    }
  }

  return (
    <section className="rounded-2xl border border-teal-900/70 bg-teal-950/20 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-teal-200">Asistente IA</h3>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">
            Analiza hasta 3 fotos, rellena solo campos vacíos y busca el precio si aún no hay valor.
          </p>
        </div>
        {usage?.metering && (
          <span className="shrink-0 rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">
            {usage.used}/{usage.limit} hoy
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={() => void handleAssist()}
        disabled={analyzing || photos.length === 0}
        className="mt-3 w-full rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-600 disabled:cursor-not-allowed disabled:bg-slate-700"
      >
        {analyzing ? 'Analizando y valorando…' : '✨ Autocompletar con IA'}
      </button>

      {photos.length === 0 && (
        <p className="mt-2 text-[11px] text-amber-300/90">Añade una foto para activar el asistente.</p>
      )}

      <p className="mt-2 text-[10px] leading-snug text-slate-500">
        Los campos rellenados por IA quedan marcados en ámbar. Las etiquetas son solo sugerencias: pulsa para añadirlas.
      </p>

      {error && (
        <p className="mt-3 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-[11px] text-red-200">{error}</p>
      )}

      {appliedCount !== null && appliedCount > 0 && (
        <p className="mt-3 rounded-lg border border-amber-900 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-200">
          Se completaron {appliedCount} campo(s) vacíos. Revisa los datos antes de guardar.
        </p>
      )}

      {suggestedTags.length > 0 && (
        <div className="mt-3">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-300/90">Etiquetas sugeridas</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {suggestedTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  onAddSuggestedTag(tag)
                  setSuggestedTags((current) => current.filter((item) => item !== tag))
                }}
                className="rounded-full border border-amber-700 bg-amber-950/40 px-2 py-0.5 text-[10px] font-semibold text-amber-200 transition hover:border-amber-500 hover:text-amber-100"
              >
                + {tag}
              </button>
            ))}
          </div>
        </div>
      )}

      {valueResult && (
        <div className="mt-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-[11px] text-slate-300">
          <p className="font-semibold text-slate-100">
            {valueResult.low > 0 && valueResult.high > 0
              ? `${money.formatEuro(valueResult.low)} – ${money.formatEuro(valueResult.high)}`
              : `≈ ${money.formatEuro(valueResult.amount)}`}
          </p>
          <p className="mt-1 text-slate-400">
            {valueResult.sourceSummary} · confianza {valueResult.confidence} · {valueResult.sampleSize} comparable(s) · {valueResult.date}
          </p>
          {valueResult.notes && <p className="mt-1 text-slate-400">{valueResult.notes}</p>}
          {valueApplied && <p className="mt-2 font-semibold text-emerald-300">Aplicado al valor del formulario.</p>}
          {!valueApplied && hasExistingValue && (
            <p className="mt-2 font-semibold text-amber-300">No se ha modificado tu valor actual.</p>
          )}
          {valueResult.sources.length > 0 && (
            <ul className="mt-2 space-y-1">
              {valueResult.sources.slice(0, 4).map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noreferrer" className="text-teal-300 underline decoration-teal-800 underline-offset-2 hover:text-teal-200">
                    {source.title}
                  </a>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {valueNote && (
        <p className="mt-3 rounded-lg border border-slate-700 bg-slate-950/60 px-3 py-2 text-[11px] text-slate-400">
          {valueNote}
        </p>
      )}
    </section>
  )
}

function collectSuggestedTags(fields: AiFieldSuggestion[], existingTags: string[]): string[] {
  const existing = new Set(existingTags.map((tag) => tag.toLocaleLowerCase('es')))
  const suggested = new Set<string>()
  fields.forEach((field) => {
    if (field.field !== 'tags' && field.field !== 'material' && field.field !== 'conservationState') return
    field.value.split(',').forEach((tag) => {
      const clean = tag.trim()
      if (!clean) return
      const key = clean.toLocaleLowerCase('es')
      if (existing.has(key)) return
      suggested.add(clean)
    })
  })
  return Array.from(suggested)
}
