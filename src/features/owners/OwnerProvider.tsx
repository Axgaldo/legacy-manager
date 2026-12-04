import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Owner } from '@/types'
import { buildOwnerResolver, DEFAULT_OWNER_NAME, normalizeOwnerKey } from '@/utils/owners'
import { ensureOwnersMigrated, subscribeToOwners } from './ownersService'

interface OwnerContextValue {
  owners: Owner[]
  loading: boolean
  /** Nombre actual a partir de ownerId; si no, el nombre heredado. */
  resolveName: (ownerId?: string, legacyName?: string) => string
  ownerIdForName: (name?: string) => string | undefined
  defaultOwnerName: string
}

const OwnerContext = createContext<OwnerContextValue | null>(null)

/**
 * Directorio de propietarios para toda la app. También lanza la migración
 * automática de los datos antiguos basados en `owner` a `ownerId`.
 */
export function OwnerProvider({ children }: { children: ReactNode }) {
  const [owners, setOwners] = useState<Owner[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => subscribeToOwners(
    (items) => { setOwners(items); setLoading(false) },
    (error) => { console.error('No se pudieron cargar los propietarios:', error); setLoading(false) },
  ), [])

  useEffect(() => {
    void ensureOwnersMigrated().catch((error) => {
      console.error('No se pudo completar la migración de propietarios:', error)
    })
  }, [])

  const resolveName = useMemo(() => buildOwnerResolver(owners), [owners])

  const ownerIdForName = useCallback((name?: string) => (
    owners.find((owner) => normalizeOwnerKey(owner.name) === normalizeOwnerKey(name))?.id
  ), [owners])

  const value = useMemo<OwnerContextValue>(() => ({
    owners,
    loading,
    resolveName,
    ownerIdForName,
    defaultOwnerName: owners[0]?.name ?? DEFAULT_OWNER_NAME,
  }), [owners, loading, resolveName, ownerIdForName])

  return <OwnerContext.Provider value={value}>{children}</OwnerContext.Provider>
}

export function useOwners(): OwnerContextValue {
  const context = useContext(OwnerContext)
  if (!context) throw new Error('useOwners debe usarse dentro de <OwnerProvider>')
  return context
}
