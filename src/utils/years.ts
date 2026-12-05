/**
 * Años seleccionables en las vistas de alquileres y gastos.
 *
 * Por defecto se muestran seis años atrás y seis adelante. Si hay datos más
 * antiguos, se incluye el año más antiguo conocido, con un límite de 100 años
 * hacia atrás para no generar listas absurdas por un dato corrupto.
 */
export function yearOptions(
  currentYear: number,
  earliestYear?: number,
  future = 6,
  defaultPast = 6,
  maxBack = 100,
): number[] {
  const oldestAllowed = currentYear - maxBack
  const from = Math.max(
    oldestAllowed,
    Math.min(currentYear - defaultPast, earliestYear ?? currentYear - defaultPast),
  )
  const to = currentYear + future
  return Array.from({ length: to - from + 1 }, (_, index) => from + index)
}

export function isYearInRange(
  value: number,
  currentYear: number,
  past = 100,
  future = 6,
): boolean {
  return Number.isInteger(value) && value >= currentYear - past && value <= currentYear + future
}
