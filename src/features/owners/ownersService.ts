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
} from 'firebase/firestore'
import { db } from '@/lib/firebase'
import { subscribeToCollection } from '@/lib/firestoreSubscriptions'
import type { Owner } from '@/types'
import { slugify } from '@/utils/slugs'
import { DEFAULT_OWNER_NAME, normalizeOwnerKey } from '@/utils/owners'

/**
 * Propietarios como entidad: colección `owners` + `ownerId` en inmuebles y
 * bienes. El campo `owner` se conserva como nombre heredado/respaldo, pero la
 * app lee el nombre actual desde `owners`, así que renombrar no toca las fichas.
 */

const OWNERS = 'owners'

export interface RenameOwnerResult {
  renamed: boolean
}

export function normalizeOwnerName(name: string): string {
  return normalizeOwnerKey(name)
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
  const clean = name.trim() || DEFAULT_OWNER_NAME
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
  const legacyOwnerKey = (data: Record<string, any>) => normalizeOwnerName(String(data.owner ?? '').trim() || DEFAULT_OWNER_NAME)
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
