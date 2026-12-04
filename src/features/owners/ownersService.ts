import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { subscribeToCollection } from '@/lib/firestoreSubscriptions'
import type { Owner } from '@/types'
import { slugify } from '@/utils/slugs'
import { DEFAULT_OWNER_NAME } from '@/utils/owners'

/**
 * Propietarios como entidad: colección `owners` + `ownerId` en inmuebles y
 * bienes. El campo `owner` se conserva como nombre heredado/respaldo, pero la
 * app lee el nombre actual desde `owners`, así que renombrar no toca las fichas.
 */

const OWNERS = 'owners'
const BATCH_LIMIT = 400
const MIGRATION_KEY = 'legacy-manager:owners-migration:v1'
const DEFAULT_OWNER = DEFAULT_OWNER_NAME

export interface RenameOwnerResult {
  renamed: boolean
}

export function normalizeOwnerName(name: string): string {
  return name.trim().toLocaleLowerCase('es')
}

function ownerDocId(name: string): string {
  const slug = slugify(name)
  return slug ? `owner_${slug}` : `owner_${crypto.randomUUID()}`
}

function mapOwner(id: string, data: Record<string, any>): Owner {
  return {
    id,
    name: String(data.name ?? '').trim() || 'Sin nombre',
    nameLower: String(data.nameLower ?? normalizeOwnerName(String(data.name ?? ''))),
    notes: typeof data.notes === 'string' ? data.notes : undefined,
    createdAt: data.createdAt,
    updatedAt: data.updatedAt,
  }
}

export function subscribeToOwners(
  onSuccess: (owners: Owner[]) => void,
  onError?: (error: Error) => void,
) {
  return subscribeToCollection<Owner>({
    name: OWNERS,
    map: mapOwner,
    sort: (a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }),
    onSuccess,
    onError,
  })
}

/** Devuelve el propietario con ese nombre, creándolo si no existe. */
export async function ensureOwnerByName(name: string): Promise<{ id: string; name: string }> {
  const clean = name.trim() || DEFAULT_OWNER
  const lower = normalizeOwnerName(clean)
  const existing = await getDocs(query(collection(db, OWNERS), where('nameLower', '==', lower)))
  if (existing.docs[0]) {
    return {
      id: existing.docs[0].id,
      name: String(existing.docs[0].data().name ?? clean),
    }
  }

  const ref = doc(db, OWNERS, ownerDocId(clean))
  const snapshot = await getDoc(ref)
  if (snapshot.exists()) {
    const storedName = String(snapshot.data().name ?? '')
    if (normalizeOwnerName(storedName) === lower) {
      return { id: ref.id, name: storedName || clean }
    }
    // El id determinista está ocupado por otro nombre: se crea uno aleatorio.
    const created = await addDoc(collection(db, OWNERS), {
      name: clean,
      nameLower: lower,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    return { id: created.id, name: clean }
  }

  await setDoc(ref, {
    name: clean,
    nameLower: lower,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return { id: ref.id, name: clean }
}

export async function createOwner(name: string): Promise<string> {
  const clean = name.trim()
  if (!clean) throw new Error('El nombre del propietario no puede estar vacío.')
  const lower = normalizeOwnerName(clean)
  const existing = await getDocs(query(collection(db, OWNERS), where('nameLower', '==', lower)))
  if (existing.docs[0]) throw new Error('Ya existe un propietario con ese nombre.')
  const ref = await addDoc(collection(db, OWNERS), {
    name: clean,
    nameLower: lower,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return ref.id
}

/** Cambia solo el nombre del propietario: no recorre inmuebles ni bienes. */
export async function renameOwner(ownerId: string, newName: string): Promise<RenameOwnerResult> {
  const clean = newName.trim()
  if (!clean) throw new Error('El nombre del propietario no puede estar vacío.')
  const ownerRef = doc(db, OWNERS, ownerId)
  const ownerSnapshot = await getDoc(ownerRef)
  if (!ownerSnapshot.exists()) throw new Error('El propietario ya no existe.')

  const lower = normalizeOwnerName(clean)
  const duplicate = await getDocs(query(collection(db, OWNERS), where('nameLower', '==', lower)))
  if (duplicate.docs.some((item) => item.id !== ownerId)) {
    throw new Error('Ya existe otro propietario con ese nombre. Elige uno distinto.')
  }

  if (normalizeOwnerName(String(ownerSnapshot.data().name ?? '')) !== lower) {
    await updateDoc(ownerRef, { name: clean, nameLower: lower, updatedAt: serverTimestamp() })
  }
  return { renamed: true }
}

/**
 * Solo se puede borrar un propietario que no tenga inmuebles ni bienes.
 * Para dejarlo sin datos primero hay que reasignarlos desde sus fichas.
 */
export async function deleteOwner(ownerId: string): Promise<void> {
  const ownerSnapshot = await getDoc(doc(db, OWNERS, ownerId))
  if (!ownerSnapshot.exists()) return
  const ownerName = String(ownerSnapshot.data().name ?? '')
  const lower = normalizeOwnerName(ownerName)

  const [properties, assets] = await Promise.all([
    getDocs(collection(db, 'properties')),
    getDocs(collection(db, 'assets')),
  ])
  const legacyOwnerKey = (data: Record<string, any>) => normalizeOwnerName(String(data.owner ?? '').trim() || DEFAULT_OWNER)
  const usedByProperty = properties.docs.some((item) => (
    item.data().ownerId === ownerId
    || (!item.data().ownerId && legacyOwnerKey(item.data()) === lower)
  ))
  const usedByAsset = assets.docs.some((item) => (
    item.data().ownerId === ownerId
    || (!item.data().ownerId && legacyOwnerKey(item.data()) === lower)
  ))
  if (usedByProperty || usedByAsset) {
    throw new Error('No se puede eliminar: todavía tiene inmuebles o bienes asignados.')
  }

  await deleteDoc(doc(db, OWNERS, ownerId))
}

let migrationPromise: Promise<{ owners: number; documents: number }> | null = null

/**
 * Migración idempotente: crea un propietario por cada nombre heredado y añade
 * `ownerId` a los inmuebles/bienes que aún no lo tienen. Se ejecuta una vez por
 * navegador (marca en `localStorage`) para no releer todos los bienes en cada
 * carga; cualquier dispositivo nuevo la repite una vez y no escribe nada si ya
 * está migrado.
 */
export function ensureOwnersMigrated(): Promise<{ owners: number; documents: number }> {
  const alreadyDone = (() => {
    try {
      return typeof window !== 'undefined' && window.localStorage.getItem(MIGRATION_KEY) === '1'
    } catch {
      return false
    }
  })()
  if (alreadyDone) return Promise.resolve({ owners: 0, documents: 0 })

  if (!migrationPromise) {
    migrationPromise = migrateLegacyOwners()
      .then((result) => {
        const online = typeof navigator === 'undefined' || navigator.onLine
        if (online) {
          try {
            window.localStorage.setItem(MIGRATION_KEY, '1')
          } catch {
            // Sin localStorage se repetirá la migración, pero es idempotente.
          }
        }
        return result
      })
      .catch((error) => {
        migrationPromise = null
        throw error
      })
  }
  return migrationPromise
}

async function migrateLegacyOwners(): Promise<{ owners: number; documents: number }> {
  const [ownersSnapshot, properties, assets] = await Promise.all([
    getDocs(collection(db, OWNERS)),
    getDocs(collection(db, 'properties')),
    getDocs(collection(db, 'assets')),
  ])

  const byName = new Map<string, { id: string; name: string }>()
  const byId = new Map<string, { id: string; name: string }>()
  ownersSnapshot.docs.forEach((item) => {
    const owner = { id: item.id, name: String(item.data().name ?? '').trim() || 'Sin nombre' }
    byId.set(owner.id, owner)
    byName.set(normalizeOwnerName(owner.name), owner)
  })

  const resolveOwner = async (name: string): Promise<string> => {
    const clean = name.trim() || DEFAULT_OWNER
    const lower = normalizeOwnerName(clean)
    const existing = byName.get(lower)
    if (existing) return existing.id

    const wantedId = ownerDocId(clean)
    const occupied = byId.get(wantedId)
    if (occupied) {
      // Colisión de slug con otro nombre: se crea uno aleatorio.
      const created = await addDoc(collection(db, OWNERS), {
        name: clean,
        nameLower: lower,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      })
      const owner = { id: created.id, name: clean }
      byId.set(owner.id, owner)
      byName.set(lower, owner)
      return owner.id
    }

    await setDoc(doc(db, OWNERS, wantedId), {
      name: clean,
      nameLower: lower,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    const owner = { id: wantedId, name: clean }
    byId.set(owner.id, owner)
    byName.set(lower, owner)
    return owner.id
  }

  const pending: Array<{ ref: ReturnType<typeof doc>; ownerId: string; ownerName: string }> = []
  for (const item of [...properties.docs, ...assets.docs]) {
    const data = item.data()
    if (data.ownerId) continue
    const name = String(data.owner ?? '').trim() || DEFAULT_OWNER
    const ownerId = await resolveOwner(name)
    pending.push({ ref: item.ref, ownerId, ownerName: byId.get(ownerId)?.name ?? name })
  }

  for (let index = 0; index < pending.length; index += BATCH_LIMIT) {
    const batch = writeBatch(db)
    pending.slice(index, index + BATCH_LIMIT).forEach(({ ref, ownerId, ownerName }) => {
      batch.update(ref, { ownerId, owner: ownerName, updatedAt: serverTimestamp() })
    })
    await batch.commit()
  }

  return { owners: byId.size, documents: pending.length }
}
