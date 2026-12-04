import { useEffect, useMemo, useState } from 'react'
import type { AssetItem, Property, RecurringExpenseSchedule } from '@/types'
import { subscribeToProperties } from '@/features/properties/propertiesService'
import { subscribeToAssets } from '@/features/collections/assetsService'
import { subscribeToAllRecurringExpenseSchedules } from '@/features/properties/recurringExpensesService'
import { useOwners } from './OwnerProvider'
import { buildOwnerSummaries } from './ownerSummary'

/**
 * Datos compartidos por el índice de Propietarios y la ficha de cada titular:
 * inmuebles, bienes y gastos periódicos, ya resumidos por propietario.
 */
export function useOwnerPortfolio() {
  const { owners, resolveName, loading: ownersLoading } = useOwners()
  const [properties, setProperties] = useState<Property[]>([])
  const [assets, setAssets] = useState<AssetItem[]>([])
  const [schedules, setSchedules] = useState<RecurringExpenseSchedule[]>([])
  const [propertiesReady, setPropertiesReady] = useState(false)
  const [assetsReady, setAssetsReady] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => subscribeToProperties(
    (items) => { setProperties(items); setPropertiesReady(true) },
    (loadError) => { setError(loadError.message); setPropertiesReady(true) },
  ), [])
  useEffect(() => subscribeToAssets(
    (items) => { setAssets(items); setAssetsReady(true) },
    (loadError) => { setError(loadError.message); setAssetsReady(true) },
  ), [])
  useEffect(() => subscribeToAllRecurringExpenseSchedules(
    setSchedules,
    (loadError) => setError(loadError.message),
  ), [])

  const summaries = useMemo(
    () => buildOwnerSummaries({ owners, properties, assets, schedules, resolve: resolveName }),
    [owners, properties, assets, schedules, resolveName],
  )

  return {
    owners,
    summaries,
    loading: ownersLoading || !propertiesReady || !assetsReady,
    error,
  }
}
