import type { AssetItem, Owner, Property } from '@/types'

export const DEFAULT_OWNER_NAME = 'Gabriel'

export interface OwnerOption {
  id: string
  name: string
  count: number
}

export function normalizeOwnerKey(name?: string | null): string {
  return (name ?? '').trim().toLocaleLowerCase('es')
}

/**
 * Resuelve el nombre visible de un propietario. La entidad `owners` manda; el
 * campo `owner` de inmuebles y bienes queda como nombre heredado/respaldo para
 * los documentos que aún no se han migrado.
 */
export function buildOwnerResolver(owners: Owner[]) {
  const byId = new Map<string, Owner>()
  const byName = new Map<string, Owner>()
  owners.forEach((owner) => {
    byId.set(owner.id, owner)
    byName.set(normalizeOwnerKey(owner.name), owner)
  })

  return (ownerId?: string, legacyName?: string): string => {
    const byIdentifier = ownerId ? byId.get(ownerId) : undefined
    if (byIdentifier) return byIdentifier.name
    const legacy = legacyName?.trim()
    if (legacy) {
      const match = byName.get(normalizeOwnerKey(legacy))
      if (match) return match.name
      return legacy
    }
    return DEFAULT_OWNER_NAME
  }
}

/** Propietarios que realmente tienen inmuebles o bienes, con su recuento. */
export function getOwnerOptions(properties: Property[], assets: AssetItem[], owners: Owner[] = []): OwnerOption[] {
  const resolve = buildOwnerResolver(owners)
  const counts = new Map<string, OwnerOption>()

  const add = (ownerId: string | undefined, legacyName: string | undefined) => {
    const name = resolve(ownerId, legacyName)
    const key = normalizeOwnerKey(name)
    const current = counts.get(key)
    if (current) {
      current.count++
      return
    }
    const id = ownerId ?? owners.find((owner) => normalizeOwnerKey(owner.name) === key)?.id ?? `legacy:${key}`
    counts.set(key, { id, name, count: 1 })
  }

  properties.forEach((property) => add(property.ownerId, property.owner))
  assets.forEach((asset) => add(asset.ownerId, asset.owner))

  return Array.from(counts.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es'))
}

export function getDefaultOwner(options: OwnerOption[]): string {
  return options[0]?.name ?? DEFAULT_OWNER_NAME
}

/** Nombre canónico de una entrada de formulario; mantiene mayúsculas de la entidad. */
export function resolveOwnerName(value: string, owners: Array<string | Owner>, defaultOwner: string): string {
  const candidate = value.trim() || defaultOwner
  const match = owners.find((owner) => (
    normalizeOwnerKey(typeof owner === 'string' ? owner : owner.name) === normalizeOwnerKey(candidate)
  ))
  if (!match) return candidate
  return typeof match === 'string' ? match : match.name
}
