import type { Property, PropertyType } from '@/types'

export type PropertyGroupBy = 'none' | 'type' | 'owner' | 'province' | 'payment'
export type PropertySortBy = 'name-asc' | 'name-desc' | 'payment-priority'

export const PROPERTY_TYPE_LABELS: Record<PropertyType, string> = {
  apartment: 'Piso',
  commercial: 'Local',
  garage: 'Garaje',
  storage: 'Trastero',
  house: 'Casa',
  rural: 'Finca',
}

export const PROPERTY_TYPE_ICONS: Record<PropertyType, string> = {
  apartment: '🏢',
  commercial: '🏪',
  garage: '🅿️',
  storage: '📦',
  house: '🏠',
  rural: '🌳',
}

export const PROPERTY_TYPE_ORDER: PropertyType[] = ['apartment', 'house', 'commercial', 'garage', 'storage', 'rural']

export function isPropertyType(value: string | null | undefined): value is PropertyType {
  return Boolean(value) && Object.prototype.hasOwnProperty.call(PROPERTY_TYPE_LABELS, value as string)
}

export interface PropertyGroup {
  key: string
  label: string
  icon: string
  items: Property[]
}

export function propertyOwner(property: Property, resolve?: (ownerId?: string, legacyName?: string) => string): string {
  if (resolve) return resolve(property.ownerId, property.owner)
  return property.owner?.trim() || 'Gabriel'
}

export function sortProperties(
  properties: Property[],
  sortBy: PropertySortBy,
  priority?: (property: Property) => number,
): Property[] {
  const direction = sortBy === 'name-desc' ? -1 : 1
  return [...properties].sort((a, b) => {
    if (sortBy === 'payment-priority' && priority) {
      const rank = priority(a) - priority(b)
      if (rank !== 0) return rank
    }
    return (
      a.name.localeCompare(b.name, 'es', { numeric: true, sensitivity: 'base' }) * direction
      || a.id.localeCompare(b.id)
    )
  })
}

export interface PaymentGroupOptions {
  groupFor: (property: Property) => string
  meta: Record<string, { label: string; icon: string }>
  order: string[]
}

export function groupProperties(
  properties: Property[],
  groupBy: PropertyGroupBy,
  resolveOwner?: (ownerId?: string, legacyName?: string) => string,
  payment?: PaymentGroupOptions,
): PropertyGroup[] {
  if (groupBy === 'none') {
    return [{ key: 'all', label: '', icon: '', items: properties }]
  }

  const groups = new Map<string, Property[]>()
  properties.forEach((property) => {
    const key = groupBy === 'type'
      ? property.type
      : groupBy === 'owner'
        ? propertyOwner(property, resolveOwner)
        : groupBy === 'payment'
          ? (payment?.groupFor(property) ?? 'other')
          : (property.province?.trim() || 'Sin provincia')
    const list = groups.get(key) ?? []
    list.push(property)
    groups.set(key, list)
  })

  const result = Array.from(groups.entries()).map(([key, items]) => {
    if (groupBy === 'owner') {
      return { key, label: key, icon: '👤', items }
    }
    if (groupBy === 'province') {
      return { key, label: key, icon: '📍', items }
    }
    if (groupBy === 'payment') {
      const info = payment?.meta[key]
      return { key, label: info?.label ?? key, icon: info?.icon ?? '·', items }
    }
    const type = key as PropertyType
    return {
      key,
      label: PROPERTY_TYPE_LABELS[type] ?? 'Otro',
      icon: PROPERTY_TYPE_ICONS[type] ?? '🏠',
      items,
    }
  })

  return result.sort((a, b) => {
    if (groupBy === 'type') {
      const rankA = PROPERTY_TYPE_ORDER.indexOf(a.key as PropertyType)
      const rankB = PROPERTY_TYPE_ORDER.indexOf(b.key as PropertyType)
      return (rankA === -1 ? PROPERTY_TYPE_ORDER.length : rankA) - (rankB === -1 ? PROPERTY_TYPE_ORDER.length : rankB)
        || a.label.localeCompare(b.label, 'es')
    }
    if (groupBy === 'payment') {
      const order = payment?.order ?? []
      const rankA = order.indexOf(a.key)
      const rankB = order.indexOf(b.key)
      return (rankA === -1 ? order.length : rankA) - (rankB === -1 ? order.length : rankB)
        || a.label.localeCompare(b.label, 'es')
    }
    return a.label.localeCompare(b.label, 'es', { numeric: true })
  })
}
