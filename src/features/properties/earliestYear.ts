import { useEffect, useState } from 'react'
import { collection, getDocs, limit, orderBy, query } from 'firebase/firestore'
import { db } from '@/lib/firebase'

/** Colecciones con un campo `year` que interesa para el rango de años. */
export type YearCollection = 'rentPayments' | 'expenses'

/**
 * Año más antiguo con datos de una colección. Se resuelve con una única
 * lectura (`orderBy('year')` + `limit(1)`) para no traer todo el histórico.
 */
export async function fetchEarliestYear(name: YearCollection): Promise<number | null> {
  try {
    const snapshot = await getDocs(query(collection(db, name), orderBy('year', 'asc'), limit(1)))
    if (snapshot.empty) return null
    const year = Number(snapshot.docs[0].data().year)
    return Number.isInteger(year) && year > 0 ? year : null
  } catch (error) {
    console.error(`No se pudo leer el año más antiguo de ${name}:`, error)
    return null
  }
}

/**
 * Devuelve el año más antiguo con datos de las colecciones indicadas, para
 * que los selectores incluyan todo el histórico real (con tope en `years.ts`).
 */
export function useEarliestDataYear(names: readonly YearCollection[]): number | null {
  const key = Array.from(new Set(names)).sort().join(',')
  const [earliest, setEarliest] = useState<number | null>(null)

  useEffect(() => {
    if (!key) return
    let active = true
    const sources = key.split(',') as YearCollection[]
    void Promise.all(sources.map(fetchEarliestYear))
      .then((values) => {
        if (!active) return
        const years = values.filter((value): value is number => value !== null)
        setEarliest(years.length ? Math.min(...years) : null)
      })
      .catch(() => {
        if (active) setEarliest(null)
      })
    return () => {
      active = false
    }
  }, [key])

  return earliest
}
