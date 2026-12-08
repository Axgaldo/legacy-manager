import type { AssetItem } from '@/types'
import { assetValue, containerLabel, inventoryNumber, isMedal } from './numismaticaUi'

/**
 * Jerarquía de álbumes y páginas.
 *
 * - **Página/ubicación**: el texto de `case_location`/`medal_location`
 *   («Álbum 1 · Hoja 1», «Estuche 1 · Bandeja 2»). Se usa para agrupar la lista.
 * - **Álbum**: el contenedor físico. Las páginas «… · Hoja N» o «… · Bandeja N»
 *   se agrupan en su contenedor padre («Álbum 1», «Estuche 1», «Maleta 1»), y si
 *   dos contenedores físicos comparten nombre se separan por país dominante o
 *   por el origen de importación cuando este identifica colecciones distintas.
 *
 * Así «Álbum 1 · Hoja 1» del imperio y de la república no se mezclan, pero las
 * hojas 1..N de cada uno forman una sola tarjeta/álbum. Lo mismo con las
 * bandejas de un estuche o una maleta. No se modifica ninguna ficha.
 */

export type PageUnit = 'hoja' | 'bandeja' | 'página'

export interface AssetAlbum {
  key: string
  label: string
  baseLabel: string
  disambiguator?: string
  assets: AssetItem[]
  count: number
  value: number
  coins: number
  medals: number
  countries: string[]
  eras: string[]
  /** Páginas/hojas/bandejas que componen el álbum (vacío en contenedores sin páginas). */
  pages: string[]
  pageCount: number
  /** Unidad de las páginas («hoja», «bandeja», «página»). */
  pageUnit?: PageUnit
  isPaged: boolean
}

export interface AlbumIndex {
  albums: AssetAlbum[]
  albumKeyByAssetId: Map<string, string>
  albumLabelByKey: Map<string, string>
  /** Etiqueta de la página/ubicación, ya desambiguada para la lista. */
  pageLabelByAssetId: Map<string, string>
}

export interface AlbumSeed {
  /** Contenedor exacto que se escribirá en `case_location`/`medal_location`. */
  container: string
  /** Siguiente número libre dentro del contenedor. */
  inventoryNumber: string
  /** País/origen común, solo cuando todas las piezas comparten uno. */
  country: string
  numismaticaType: 'moneda' | 'medalla'
}

const PAGE_SUFFIX = /\s*·\s*(hoja|bandeja|página|pagina)\s+\d+\.?(?:\s*·\s*#?\s*\d+)?\s*$/i
const PAGE_ONLY = /^(hoja|bandeja|página|pagina)\s+\d+\.?$/i

function normalize(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('es')
}

function normalizeUnit(unit: string): PageUnit {
  const clean = normalize(unit)
  if (clean === 'bandeja') return 'bandeja'
  if (clean === 'hoja') return 'hoja'
  return 'página'
}

function pageMatch(label: string): RegExpMatchArray | null {
  return label.match(PAGE_SUFFIX)
}

/** Unidad de página de una etiqueta («Estuche 1 · Bandeja 2» → «bandeja»). */
export function pageUnitOf(label: string): PageUnit | undefined {
  const match = pageMatch(label)
  return match ? normalizeUnit(match[1]) : undefined
}

/** Etiqueta de página ordenable por su número final («… Bandeja 10» después de «… Bandeja 9»). */
function pageNumber(label: string): number {
  const match = label.match(PAGE_SUFFIX)
  if (!match) return Number.POSITIVE_INFINITY
  const numbers = match[0].match(/\d+/g)
  return numbers?.length ? Number.parseInt(numbers[0], 10) : Number.POSITIVE_INFINITY
}

/**
 * Cambia el nombre base de un contenedor conservando el sufijo de página.
 * «Álbum 1 · Hoja 2» + «Álbum romano» → «Álbum romano · Hoja 2».
 */
export function renameContainerLabel(label: string, newBase: string): string {
  const cleanBase = newBase.trim().replace(/\s+/g, ' ')
  if (!cleanBase) return label
  const match = pageMatch(label)
  return match ? `${cleanBase}${match[0]}` : cleanBase
}

function countryOf(asset: AssetItem): string {
  return asset.country?.trim() || asset.placeOfOrigin?.trim() || ''
}

function topValues(values: string[], limit: number): string[] {
  const counts = new Map<string, { label: string; count: number }>()
  values.forEach((value) => {
    const label = value.trim()
    if (!label) return
    const key = normalize(label)
    const current = counts.get(key)
    if (current) current.count++
    else counts.set(key, { label, count: 1 })
  })
  return Array.from(counts.values())
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, 'es', { numeric: true }))
    .slice(0, limit)
    .map((item) => item.label)
}

function dominantCountry(assets: AssetItem[]): string | undefined {
  return topValues(assets.map(countryOf), 1)[0]
}

function pageInfo(asset: AssetItem): { pageLabel: string; albumBase: string; isPage: boolean } {
  const pageLabel = containerLabel(asset)
  const match = pageMatch(pageLabel)
  if (!match) return { pageLabel, albumBase: pageLabel, isPage: false }
  return {
    pageLabel,
    albumBase: pageLabel.replace(PAGE_SUFFIX, '').trim() || pageLabel,
    isPage: true,
  }
}

/**
 * Tramo útil de `import_source`: normalmente el último («romanos/Denarios
 * imperio» → «Denarios imperio»). Si repite el nombre del álbum, el primero.
 * Las fuentes que solo identifican la página («cobre/Maleta 1/Bandeja 2») no
 * distinguen contenedores y devuelven `undefined`.
 */
function sourceSuffix(source: string, baseLabel: string): string | undefined {
  const parts = source.split('/').map((part) => part.trim()).filter(Boolean)
  const last = parts[parts.length - 1]
  if (last && normalize(last) !== normalize(baseLabel) && !PAGE_ONLY.test(last)) return last
  if (last && normalize(last) === normalize(baseLabel)) {
    const first = parts[0]
    if (first && normalize(first) !== normalize(baseLabel)) return first
  }
  return undefined
}

/** Una fuente que solo aporta la página no separa un contenedor de otro. */
function sourceIsPageLike(source: string, baseLabel: string): boolean {
  const parts = source.split('/').map((part) => part.trim()).filter(Boolean)
  const last = parts[parts.length - 1]
  if (!last) return true
  return normalize(last) === normalize(baseLabel) || PAGE_ONLY.test(last)
}

function makeAlbum(
  key: string,
  label: string,
  baseLabel: string,
  disambiguator: string | undefined,
  assets: AssetItem[],
  isPaged: boolean,
): AssetAlbum {
  const pages = isPaged
    ? Array.from(new Set(assets.map((asset) => containerLabel(asset))))
      .sort((a, b) => pageNumber(a) - pageNumber(b) || a.localeCompare(b, 'es', { numeric: true }))
    : []
  return {
    key,
    label,
    baseLabel,
    disambiguator,
    assets,
    count: assets.length,
    value: assets.reduce((total, asset) => total + assetValue(asset), 0),
    coins: assets.filter((asset) => !isMedal(asset)).length,
    medals: assets.filter((asset) => isMedal(asset)).length,
    countries: topValues(assets.map(countryOf), 3),
    eras: topValues(assets.map((asset) => asset.era || asset.historicalEra || ''), 2),
    pages,
    pageCount: pages.length,
    pageUnit: pages.length ? pageUnitOf(pages[0]) : undefined,
    isPaged,
  }
}

/** Recalcula las cifras de un álbum conservando su identidad (clave y etiqueta). */
export function albumWithAssets(album: AssetAlbum, assets: AssetItem[]): AssetAlbum {
  return makeAlbum(album.key, album.label, album.baseLabel, album.disambiguator, assets, album.isPaged)
}

interface Partition {
  source: string
  labelHint?: string
  countryHint?: string
  assets: AssetItem[]
}

/** Reparte las piezas sin origen entre la partición que mejor encaje. */
function attachOrphans(partitions: Partition[], orphans: AssetItem[]) {
  orphans.forEach((asset) => {
    const assetPage = normalize(containerLabel(asset))
    let candidates = partitions.filter((partition) => (
      partition.assets.some((item) => normalize(containerLabel(item)) === assetPage)
    ))
    const country = normalize(countryOf(asset))
    if (candidates.length > 1 && country) {
      const byCountry = candidates.filter((partition) => normalize(partition.countryHint ?? '') === country)
      if (byCountry.length === 1) candidates = byCountry
    }
    if (candidates.length === 0 && country) {
      const byCountry = partitions.filter((partition) => normalize(partition.countryHint ?? '') === country)
      if (byCountry.length === 1) candidates = byCountry
    }
    const target = candidates.length === 1
      ? candidates[0]
      : [...partitions].sort((a, b) => b.assets.length - a.assets.length)[0]
    if (target) target.assets.push(asset)
  })
}

export function buildAlbumIndex(assets: AssetItem[]): AlbumIndex {
  const simple: AssetItem[] = []
  const paged: AssetItem[] = []
  const pageByAssetId = new Map<string, ReturnType<typeof pageInfo>>()

  assets.forEach((asset) => {
    const info = pageInfo(asset)
    pageByAssetId.set(asset.id, info)
    if (info.isPage) paged.push(asset)
    else simple.push(asset)
  })

  const simpleLabels = new Set(simple.map((asset) => containerLabel(asset)))
  const albums: AssetAlbum[] = []
  const albumKeyByAssetId = new Map<string, string>()
  const pageLabelByAssetId = new Map<string, string>()

  // Contenedores sin páginas: el propio contenedor es el álbum.
  const simpleGroups = new Map<string, AssetItem[]>()
  simple.forEach((asset) => {
    const label = containerLabel(asset)
    const list = simpleGroups.get(label) ?? []
    list.push(asset)
    simpleGroups.set(label, list)
  })
  simpleGroups.forEach((items, label) => {
    const album = makeAlbum(`simple:${label}`, label, label, undefined, items, false)
    albums.push(album)
    items.forEach((asset) => {
      albumKeyByAssetId.set(asset.id, album.key)
      pageLabelByAssetId.set(asset.id, label)
    })
  })

  // Páginas/hojas/bandejas: se agrupan por contenedor padre.
  const byBase = new Map<string, AssetItem[]>()
  paged.forEach((asset) => {
    const base = pageByAssetId.get(asset.id)!.albumBase
    const list = byBase.get(base) ?? []
    list.push(asset)
    byBase.set(base, list)
  })

  byBase.forEach((items, baseLabel) => {
    const sourceGroups = new Map<string, AssetItem[]>()
    const orphans: AssetItem[] = []
    items.forEach((asset) => {
      const source = (asset.import_source ?? '').trim()
      if (!source) {
        orphans.push(asset)
        return
      }
      const list = sourceGroups.get(source) ?? []
      list.push(asset)
      sourceGroups.set(source, list)
    })

    const entries = Array.from(sourceGroups.entries()).map(([source, list]): Partition => ({
      source,
      countryHint: dominantCountry(list),
      assets: list,
    }))

    let partitions: Partition[]
    let disambiguatorFor: (partition: Partition) => string | undefined

    if (entries.length === 0) {
      partitions = [{ source: '', assets: items }]
      disambiguatorFor = () => undefined
    } else {
      const countries = entries.map((entry) => entry.countryHint).filter((country): country is string => Boolean(country))
      const distinctCountries = new Set(countries.map(normalize))
      const splitByCountry = distinctCountries.size > 1
      const splitBySource = !splitByCountry
        && entries.length > 1
        && entries.every((entry) => !sourceIsPageLike(entry.source, baseLabel))

      if (splitByCountry) {
        const byCountry = new Map<string, Partition>()
        entries.forEach((entry) => {
          if (!entry.countryHint) {
            orphans.push(...entry.assets)
            return
          }
          const key = normalize(entry.countryHint)
          const current = byCountry.get(key)
          if (current) current.assets.push(...entry.assets)
          else {
            byCountry.set(key, {
              source: entry.source,
              labelHint: entry.countryHint,
              countryHint: entry.countryHint,
              assets: [...entry.assets],
            })
          }
        })
        partitions = Array.from(byCountry.values())
        disambiguatorFor = (partition) => partition.labelHint
      } else if (splitBySource) {
        partitions = entries
        disambiguatorFor = (partition) => sourceSuffix(partition.source, baseLabel) ?? partition.source
      } else {
        partitions = [{ source: entries.map((entry) => entry.source).join('||'), assets: entries.flatMap((entry) => entry.assets) }]
        disambiguatorFor = (partition) => {
          // Solo hace falta desambiguar si hay un contenedor «simple» homónimo.
          if (!simpleLabels.has(baseLabel)) return undefined
          return dominantCountry(partition.assets)
            ?? sourceSuffix(partition.source.split('||')[0] ?? '', baseLabel)
            ?? 'Páginas'
        }
      }

      attachOrphans(partitions, orphans)
    }

    partitions.forEach((partition) => {
      const disambiguator = disambiguatorFor(partition)
      const label = disambiguator ? `${baseLabel} · ${disambiguator}` : baseLabel
      const key = `page:${baseLabel}||${partition.source}||${disambiguator ?? ''}`
      const album = makeAlbum(key, label, baseLabel, disambiguator, partition.assets, true)
      albums.push(album)
      partition.assets.forEach((asset) => {
        albumKeyByAssetId.set(asset.id, album.key)
        const pageLabel = pageByAssetId.get(asset.id)!.pageLabel
        pageLabelByAssetId.set(asset.id, disambiguator ? `${pageLabel} · ${disambiguator}` : pageLabel)
      })
    })
  })

  // Etiquetas únicas (raro, pero dos orígenes podrían llamarse igual).
  const labelCounts = new Map<string, number>()
  albums.forEach((album) => {
    const normalized = normalize(album.label)
    const count = (labelCounts.get(normalized) ?? 0) + 1
    labelCounts.set(normalized, count)
    if (count > 1) album.label = `${album.label} (${count})`
  })

  albums.sort((a, b) => a.label.localeCompare(b.label, 'es', { numeric: true }))

  const albumLabelByKey = new Map<string, string>()
  albums.forEach((album) => albumLabelByKey.set(album.key, album.label))

  return { albums, albumKeyByAssetId, albumLabelByKey, pageLabelByAssetId }
}

/** Última página física del contenedor (la de número más alto). */
function lastPage(album: AssetAlbum): string | undefined {
  if (!album.pages.length) return undefined
  return [...album.pages].sort((a, b) => pageNumber(a) - pageNumber(b))[album.pages.length - 1]
}

/**
 * Datos para crear una pieza nueva dentro de un álbum: contenedor exacto,
 * siguiente número libre y país común. En álbumes con páginas se usa la última
 * página física; así una pieza nueva de «Estuche 1» cae en su última bandeja.
 */
export function nextAlbumSeed(album: AssetAlbum): AlbumSeed {
  let maxNumber = 0
  album.assets.forEach((asset) => {
    const match = inventoryNumber(asset).match(/\d+/)
    if (match) maxNumber = Math.max(maxNumber, Number.parseInt(match[0], 10))
  })

  const countries = new Set(
    album.assets.map(countryOf).filter(Boolean).map(normalize),
  )
  const country = countries.size === 1
    ? album.assets.map(countryOf).find(Boolean) ?? ''
    : ''

  const medals = album.assets.filter(isMedal).length
  const coins = album.assets.length - medals

  return {
    container: lastPage(album) ?? album.baseLabel,
    inventoryNumber: String(maxNumber + 1),
    country,
    numismaticaType: medals > 0 && coins === 0 ? 'medalla' : 'moneda',
  }
}
