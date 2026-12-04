import { useMemo, useState } from 'react'
import { normalizeOwnerKey } from '@/utils/owners'

const CONTROL_CLASS = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20'

/**
 * Selector de propietario para las fichas de inmuebles y bienes: elegir uno
 * existente o crear uno nuevo. El alta se confirma al guardar el documento, no
 * al aceptar el nombre, para no dejar propietarios vacíos si se cancela.
 */
export default function OwnerPicker({
  owners,
  value,
  defaultOwner,
  onChange,
}: {
  owners: string[]
  value: string
  defaultOwner: string
  onChange: (name: string) => void
}) {
  const selected = value || defaultOwner
  const [creating, setCreating] = useState(false)
  const [draft, setDraft] = useState('')
  const [acceptedNewName, setAcceptedNewName] = useState<string | null>(null)

  const options = useMemo(() => {
    const names = [...owners]
    if (selected && !names.some((name) => normalizeOwnerKey(name) === normalizeOwnerKey(selected))) {
      names.unshift(selected)
    }
    return names
  }, [owners, selected])

  const accept = () => {
    const clean = draft.trim()
    if (!clean) return
    const existing = owners.find((name) => normalizeOwnerKey(name) === normalizeOwnerKey(clean))
    const finalName = existing ?? clean
    onChange(finalName)
    setAcceptedNewName(existing ? null : finalName)
    setCreating(false)
    setDraft('')
  }

  const cancel = () => {
    setCreating(false)
    setDraft('')
  }

  const isPendingNew = Boolean(
    acceptedNewName
    && normalizeOwnerKey(acceptedNewName) === normalizeOwnerKey(selected)
    && !owners.some((name) => normalizeOwnerKey(name) === normalizeOwnerKey(selected)),
  )

  return (
    <div>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        {creating ? (
          <>
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault()
                  accept()
                } else if (event.key === 'Escape') {
                  event.preventDefault()
                  cancel()
                }
              }}
              placeholder="Nombre del nuevo propietario"
              className={CONTROL_CLASS}
            />
            <div className="flex shrink-0 gap-2">
              <button
                type="button"
                onClick={accept}
                disabled={!draft.trim()}
                className="rounded-xl bg-teal-700 px-3 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-600 disabled:cursor-not-allowed disabled:bg-slate-700"
              >
                Aceptar
              </button>
              <button
                type="button"
                onClick={cancel}
                className="rounded-xl border border-slate-700 px-3 py-2.5 text-sm font-semibold text-slate-300 transition hover:bg-slate-800"
              >
                Cancelar
              </button>
            </div>
          </>
        ) : (
          <>
            <select
              value={selected}
              onChange={(event) => {
                onChange(event.target.value)
                setAcceptedNewName(null)
              }}
              className={`${CONTROL_CLASS} min-w-0 flex-1`}
            >
              {options.length === 0 && <option value="">Sin propietarios</option>}
              {options.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
            <button
              type="button"
              onClick={() => {
                setDraft('')
                setCreating(true)
              }}
              className="shrink-0 rounded-xl border border-slate-700 px-3 py-2.5 text-sm font-semibold text-slate-300 transition hover:border-teal-600 hover:text-teal-200"
            >
              + Nuevo propietario
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-[11px] text-slate-500">
        {isPendingNew
          ? `El propietario «${selected}» se creará al guardar.`
          : 'Elige un propietario existente o crea uno nuevo.'}
      </p>
    </div>
  )
}
