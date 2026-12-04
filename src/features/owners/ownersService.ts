import { collection, getDocs, serverTimestamp, writeBatch } from 'firebase/firestore'
import { db } from '@/lib/firebase'

/**
 * Un propietario es un nombre dentro de `property.owner` y `asset.owner`; no hay
 * colección de propietarios. Renombrar es actualizar ese nombre en todos los
 * documentos que lo usan (incluida la papelera) en lotes de 400.
 */
export interface RenameOwnerResult {
  properties: number
  assets: number
}

const BATCH_LIMIT = 400

export async function renameOwner(from: string, to: string): Promise<RenameOwnerResult> {
  const currentName = from.trim()
  const newName = to.trim()
  if (!currentName) throw new Error('El propietario original no es válido.')
  if (!newName) throw new Error('El nombre del propietario no puede estar vacío.')
  if (currentName === newName) return { properties: 0, assets: 0 }

  // Se leen las colecciones completas para incluir también los documentos sin
  // `owner`, que la app muestra como «Gabriel». Renombrar es una acción rara.
  const [properties, assets] = await Promise.all([
    getDocs(collection(db, 'properties')),
    getDocs(collection(db, 'assets')),
  ])
  const belongsToOwner = (data: Record<string, any>) => (String(data.owner ?? '').trim() || 'Gabriel') === currentName
  const propertyRefs = properties.docs.filter((item) => belongsToOwner(item.data())).map((item) => item.ref)
  const assetRefs = assets.docs.filter((item) => belongsToOwner(item.data())).map((item) => item.ref)
  const refs = [...propertyRefs, ...assetRefs]
  for (let index = 0; index < refs.length; index += BATCH_LIMIT) {
    const batch = writeBatch(db)
    refs.slice(index, index + BATCH_LIMIT).forEach((ref) => {
      batch.update(ref, { owner: newName, updatedAt: serverTimestamp() })
    })
    await batch.commit()
  }

  return { properties: propertyRefs.length, assets: assetRefs.length }
}
