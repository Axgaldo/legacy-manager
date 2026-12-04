import { useOwners } from '@/features/owners/OwnerProvider'

/**
 * Compatibilidad para los formularios: nombres del directorio de propietarios
 * y propietario por defecto. La fuente es la colección `owners`, no los datos.
 */
export function useOwnerDirectory() {
  const { owners, defaultOwnerName } = useOwners()
  return { owners: owners.map((owner) => owner.name), defaultOwner: defaultOwnerName }
}
