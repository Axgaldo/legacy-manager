import { useEffect, useState } from 'react'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { renameContainerLabel, type AssetAlbum } from './containers'

/**
 * Renombrado seguro de un álbum/contenedor. No fusiona ni reescribe fichas:
 * solo cambia el texto del contenedor conservando las hojas o bandejas.
 */
export default function RenameAlbumModal({
  album,
  onClose,
  onRename,
}: {
  album: AssetAlbum | null
  onClose: () => void
  onRename: (album: AssetAlbum, newName: string) => Promise<void>
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const trapRef = useFocusTrap<HTMLDivElement>(Boolean(album), onClose)

  useEffect(() => {
    if (!album) return
    setName(album.baseLabel)
    setError('')
    setIsSaving(false)
  }, [album])

  if (!album) return null

  const trimmed = name.trim().replace(/\s+/g, ' ')
  const unchanged = trimmed === album.baseLabel.trim()
  const canSave = Boolean(trimmed) && !unchanged && !isSaving

  const submit = async () => {
    if (!canSave) return
    setIsSaving(true)
    setError('')
    try {
      await onRename(album, trimmed)
      onClose()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo renombrar el álbum.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6">
      <div
        ref={trapRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="rename-album-title"
        className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-slate-700 bg-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-800 px-5 py-4">
          <div>
            <h2 id="rename-album-title" className="text-lg font-semibold text-slate-100">Renombrar álbum</h2>
            <p className="mt-1 text-xs text-slate-400">Se cambiará el contenedor de sus {album.count} pieza(s).</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          >
            ✕
          </button>
        </div>

        <form
          onSubmit={(event) => {
            event.preventDefault()
            void submit()
          }}
          className="space-y-4 p-5"
        >
          {error && <p role="alert" className="rounded-xl border border-red-900 bg-red-950/50 p-3 text-sm text-red-300">{error}</p>}

          <div>
            <label htmlFor="rename-album-input" className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Nombre del contenedor</label>
            <input
              id="rename-album-input"
              autoFocus
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20"
              placeholder="Ej: Estuche 1"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              {album.isPaged
                ? `Las ${album.pageCount} página(s) conservan su hoja o bandeja («${album.pages[0] ?? album.baseLabel}»).`
                : 'El nombre actual del contenedor se sustituirá en todas sus piezas.'}
            </p>
            {trimmed && trimmed !== album.baseLabel.trim() && (
              <p className="mt-2 rounded-lg border border-teal-900 bg-teal-950/40 px-3 py-2 text-[11px] text-teal-200">
                Ejemplo: {album.pages[0] ? renameContainerLabel(album.pages[0], trimmed) : trimmed}
              </p>
            )}
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-800 pt-4">
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">Cancelar</button>
            <button
              type="submit"
              disabled={!canSave}
              className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSaving ? 'Renombrando…' : 'Renombrar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
