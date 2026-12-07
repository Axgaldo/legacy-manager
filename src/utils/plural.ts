/** Elige singular o plural según la cantidad. */
export function pluralize(count: number, singular: string, plural: string): string {
  return count === 1 ? singular : plural
}

/** Texto listo para UI: «1 mensualidad pendiente», «2 mensualidades pendientes». */
export function pluralCount(count: number, singular: string, plural: string): string {
  return `${count} ${pluralize(count, singular, plural)}`
}
