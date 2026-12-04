import { useState } from 'react'
import type { AssetCategory } from '@/types'
import { useMoney } from '@/features/privacy/money'
import { useToast } from '@/components/ui/ToastProvider'
import { analyzeAsset, isAiEnabled, estimateAssetValue } from './aiService'
import type { AiFieldSuggestion, AiMarketValue, AiUsage } from './types'

/**
 * Asistente opcional dentro de la ficha de un bien. No se muestra si la build
 * no tiene configurada `VITE_AI_WORKER_URL`.
 */
export default function AiAssetAssistant({
  category,
  numismaticaType,
  photos,
  hasExistingValue,
  buildDetails,
  onApplyFields,
  onApplyValue,
}: {
  category: AssetCategory
  numismaticaType: 'moneda' | 'medalla'
  photos: string[]
  hasExistingValue: boolean
  buildDetails: () => string
  onApplyFields: (fields: AiFieldSuggestion[]) => number
  onApplyValue: (value: AiMarketValue) => void
}) {
  const money = useMoney()
  const toast = useToast()
  const [analyzing, setAnalyzing] = useState(false)
  const [valuing, setValuing] = useState(false)
  const [error, setError] = useState('')
  const [appliedCount, setAppliedCount] = useState<number | null>(null)
  const [valueResult, setValueResult] = useState<AiMarketValue | null>(null)
  const [valueApplied, setValueApplied] = useState(false)
  const [usage, setUsage] = useState<AiUsage | null>(null)

  if (!isAiEnabled()) return null

  const handleAnalyze = async () => {
    if (!photos.length) {
      setError('Añade al menos una foto para que la IA pueda analizarla.')
      return
    }
    setAnalyzing(true)
    setError('')
    setAppliedCount(null)
    try {
      const { result: analyzed, usage: nextUsage } = await analyzeAsset({ category, numismaticaType, photos })
      setUsage(nextUsage)
      const applied = onApplyFields(analyzed.fields)
      setAppliedCount(applied)
      if (applied > 0) {
        toast.showToast(`IA completó ${applied} campo(s). Revisa los datos antes de guardar.`, { kind: 'success' })
      } else {
        toast.showToast('La IA no encontró datos nuevos que aplicar.', { kind: 'info' })
      }
    } catch (analyzeError) {
      setError(analyzeError instanceof Error ? analyzeError.message : 'No se pudo analizar la imagen.')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleValue = async () => {
    const details = buildDetails()
    if (!details && !photos.length) {
      setError('Añade una descripción o una foto para estimar el valor.')
      return
    }
    setValuing(true)
    setError('')
    setValueResult(null)
    setValueApplied(false)
    try {
      const { result: estimated, usage: nextUsage } = await estimateAssetValue({
        category,
        name: '',
        details,
        photos,
      })
      setUsage(nextUsage)
      setValueResult(estimated)
      if (estimated.amount <= 0) {
        toast.showToast('No hay comparables suficientes para una estimación fiable.', { kind: 'info' })
        return
      }
      if (hasExistingValue) {
        toast.showToast('Ya hay un valor introducido. Te muestro la estimación sin modificarlo.', { kind: 'info' })
        return
      }
      onApplyValue(estimated)
      setValueApplied(true)
      toast.showToast('Valor de mercado estimado aplicado. Revisa el rango y la fuente.', { kind: 'success' })
    } catch (valueError) {
      setError(valueError instanceof Error ? valueError.message : 'No se pudo estimar el valor.')
    } finally {
      setValuing(false)
    }
  }

  return (
    <section className="rounded-2xl border border-teal-900/70 bg-teal-950/20 p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wider text-teal-200">Asistente IA</h3>
          <p className="mt-1 text-[11px] leading-snug text-slate-400">
            Analiza hasta 3 fotos y rellena solo los campos vacíos. No sustituye tu revisión.
          </p>
        </div>
        {usage?.metering && (
          <span className="shrink-0 rounded-full border border-slate-700 px-2 py-0.5 text-[10px] text-slate-400">
            {usage.used}/{usage.limit} hoy
          </span>
        )}
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => void handleAnalyze()}
          disabled={analyzing || photos.length === 0}
          className="rounded-xl bg-teal-700 px-3 py-2.5 text-xs font-semibold text-white transition hover:bg-teal-600 disabled:cursor-not-allowed disabled:bg-slate-700"
        >
          {analyzing ? 'Analizando…' : '✨ Autocompletar con IA'}
        </button>
        <button
          type="button"
          onClick={() => void handleValue()}
          disabled={valuing}
          className="rounded-xl border border-teal-800 px-3 py-2.5 text-xs font-semibold text-teal-200 transition hover:border-teal-600 hover:bg-teal-950/40 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {valuing ? 'Buscando precios…' : '💶 Estimar valor de mercado'}
        </button>
      </div>

      {photos.length === 0 && (
        <p className="mt-2 text-[11px] text-amber-300/90">Añade una foto para activar el autocompletado.</p>
      )}

      {error && (
        <p className="mt-3 rounded-lg border border-red-900 bg-red-950/50 px-3 py-2 text-[11px] text-red-200">{error}</p>
      )}

      {appliedCount !== null && appliedCount > 0 && (
        <p className="mt-3 rounded-lg border border-teal-900 bg-teal-950/40 px-3 py-2 text-[11px] text-teal-200">
          Se completaron {appliedCount} campo(s) vacíos. Revisa los datos antes de guardar.
        </p>
      )}

      {valueResult && (
        <div className="mt-3 rounded-xl border border-slate-700 bg-slate-950/60 p-3 text-[11px] text-slate-300">
          <p className="font-semibold text-slate-100">
            {valueResult.low > 0 && valueResult.high > 0
              ? `${money.formatEuro(valueResult.low)} – ${money.formatEuro(valueResult.high)}`
              : valueResult.amount > 0
                ? `≈ ${money.formatEuro(valueResult.amount)}`
                : 'Sin estimación fiable'}
          </p>
          <p className="mt-1 text-slate-400">
            {valueResult.sourceSummary} · confianza {valueResult.confidence} · {valueResult.date}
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
    </section>
  )
}
