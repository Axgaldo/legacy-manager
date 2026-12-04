import { useState, type FormEvent } from 'react'
import type { Owner } from '@/types'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { createOwner, renameOwner } from './ownersService'

/**
 * Alta y renombrado de propietarios. Solo se edita el nombre: el resto de sus
 * datos patrimoniales se calcula a partir de sus inmuebles y bienes.
 */
export default function OwnerFormModal({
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
