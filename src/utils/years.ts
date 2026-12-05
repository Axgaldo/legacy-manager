/**
 * Años seleccionables en las vistas de alquileres y gastos: por defecto dos
 * años atrás y dos hacia delante. Al cambiar de año natural, el rango se
 * desplaza solo (en 2027 aparecerán 2029, etc.).
 */
export function yearOptions(currentYear: number, past = 2, future = 2): number[] {
  const from = currentYear - past
  const to = currentYear + future
  return Array.from({ length: to - from + 1 }, (_, index) => from + index)
}

export function isYearInRange(value: number, currentYear: number, past = 2, future = 2): boolean {
  return Number.isInteger(value) && value >= currentYear - past && value <= currentYear + future
}
