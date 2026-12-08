import { describe, expect, it } from 'vitest'
import type { AssetItem } from '@/types'
import { albumWithAssets, buildAlbumIndex, nextAlbumSeed, pageUnitOf, renameContainerLabel } from './containers'

function coin(overrides: Partial<AssetItem> = {}): AssetItem {
  return {
    id: 'a1',
    name: 'Denario',
    owner: 'Gabriel',
    category: 'numismatica',
    numismatica_type: 'moneda',
    case_location: 'Álbum 1 · Hoja 1',
    photos: [],
    ...overrides,
  }
}

describe('buildAlbumIndex', () => {
  it('agrupa todas las hojas de un mismo álbum y separa los homónimos por país', () => {
    const index = buildAlbumIndex([
      coin({ id: 'rep1', case_location: 'Álbum 1 · Hoja 1', country: 'República Romana', import_source: 'romanos/Denarios república' }),
      coin({ id: 'rep2', case_location: 'Álbum 1 · Hoja 2', country: 'República Romana', import_source: 'romanos/Denarios república' }),
      coin({ id: 'imp1', case_location: 'Álbum 1 · Hoja 1', country: 'Imperio Romano', import_source: 'romanos/Denarios imperio' }),
      coin({ id: 'imp2', case_location: 'Álbum 1 · Hoja 2', country: 'Imperio Romano', import_source: 'romanos/Denarios imperio' }),
    ])

    expect(index.albums.map((album) => album.label)).toEqual([
      'Álbum 1 · Imperio Romano',
      'Álbum 1 · República Romana',
    ])
    expect(index.albums[0].pages).toEqual(['Álbum 1 · Hoja 1', 'Álbum 1 · Hoja 2'])
    expect(index.albums[0].count).toBe(2)
    expect(index.albumKeyByAssetId.get('rep1')).not.toBe(index.albumKeyByAssetId.get('imp1'))
    expect(index.pageLabelByAssetId.get('rep1')).toBe('Álbum 1 · Hoja 1 · República Romana')
    expect(index.pageLabelByAssetId.get('imp2')).toBe('Álbum 1 · Hoja 2 · Imperio Romano')
  })

  it('distingue un álbum moderno sin hojas de un álbum romano con el mismo nombre', () => {
    const index = buildAlbumIndex([
      coin({ id: 'modern', case_location: 'Álbum 1', country: 'España', import_source: 'plata/Álbum 1' }),
      coin({ id: 'imp', case_location: 'Álbum 1 · Hoja 1', country: 'Imperio Romano', import_source: 'romanos/Denarios imperio' }),
    ])

    expect(index.albums.map((album) => album.label)).toEqual([
      'Álbum 1',
      'Álbum 1 · Imperio Romano',
    ])
    expect(index.albums.find((album) => album.label === 'Álbum 1')?.pages).toEqual([])
    expect(index.albums.find((album) => album.label === 'Álbum 1 · Imperio Romano')?.pageCount).toBe(1)
  })

  it('no parte un álbum con nombre propio aunque llegue en varios orígenes', () => {
    const index = buildAlbumIndex([
      coin({ id: 'uk', case_location: 'Varios países', country: 'Reino Unido', import_source: 'varios/Reino Unido' }),
      coin({ id: 'ch', case_location: 'Varios países', country: 'Suiza', import_source: 'varios/Suiza' }),
      coin({ id: 'es', case_location: 'Varios países', country: 'España', import_source: 'varios/España' }),
    ])
    expect(index.albums).toHaveLength(1)
    expect(index.albums[0].label).toBe('Varios países')
    expect(index.albums[0].count).toBe(3)
    expect(index.albums[0].pageCount).toBe(0)
  })

  it('recalcula las cifras conservando la identidad al filtrar', () => {
    const index = buildAlbumIndex([
      coin({ id: 'a', case_location: 'Álbum 1 · Hoja 1', country: 'Imperio Romano', import_source: 'romanos/Imperio', value: 100 }),
      coin({ id: 'b', case_location: 'Álbum 1 · Hoja 2', country: 'Imperio Romano', import_source: 'romanos/Imperio', value: 200 }),
    ])
    const album = index.albums[0]
    const filtered = albumWithAssets(album, [album.assets[0]])
    expect(filtered.key).toBe(album.key)
    expect(filtered.label).toBe(album.label)
    expect(filtered.count).toBe(1)
    expect(filtered.value).toBe(100)
    expect(filtered.pageCount).toBe(1)
  })

  it('agrupa las bandejas de un mismo estuche en un solo álbum', () => {
    const index = buildAlbumIndex([
      coin({ id: 'b1', case_location: 'Estuche 1 · Bandeja 1', country: 'Imperio Romano', import_source: 'romanos/Estuche 1' }),
      coin({ id: 'b2', case_location: 'Estuche 1 · Bandeja 2', country: 'Imperio Romano', import_source: 'romanos/Estuche 1' }),
      coin({ id: 'b3', case_location: 'Estuche 2 · Bandeja 1', country: 'Imperio Romano', import_source: 'romanos/Estuche 2' }),
    ])

    expect(index.albums.map((album) => album.label)).toEqual(['Estuche 1', 'Estuche 2'])
    const estuche = index.albums.find((album) => album.label === 'Estuche 1')!
    expect(estuche.pages).toEqual(['Estuche 1 · Bandeja 1', 'Estuche 1 · Bandeja 2'])
    expect(estuche.pageUnit).toBe('bandeja')
    expect(estuche.pageCount).toBe(2)
    expect(estuche.count).toBe(2)
  })

  it('fusiona una maleta cuyas bandejas llegaron en orígenes distintos', () => {
    const index = buildAlbumIndex([
      coin({ id: 'm1', case_location: 'Maleta 1 · Bandeja 1', country: 'España', import_source: 'cobre/Maleta 1/Bandeja 1' }),
      coin({ id: 'm2', case_location: 'Maleta 1 · Bandeja 2', country: 'España', import_source: 'cobre/Maleta 1/Bandeja 2' }),
      coin({ id: 'm3', case_location: 'Maleta 1 · Bandeja 3', country: 'España', import_source: 'cobre/Maleta 1/Bandeja 3' }),
    ])

    expect(index.albums).toHaveLength(1)
    expect(index.albums[0].label).toBe('Maleta 1')
    expect(index.albums[0].pageCount).toBe(3)
    expect(index.albums[0].count).toBe(3)
  })

  it('incorpora una pieza nueva sin origen al álbum existente', () => {
    const index = buildAlbumIndex([
      coin({ id: 'a', case_location: 'Estuche 1 · Bandeja 1', country: 'Imperio Romano', import_source: 'romanos/Estuche 1' }),
      coin({ id: 'b', case_location: 'Estuche 1 · Bandeja 1', inventory_number: '2' }),
    ])

    expect(index.albums).toHaveLength(1)
    expect(index.albums[0].label).toBe('Estuche 1')
    expect(index.albums[0].count).toBe(2)
  })

  it('asigna una pieza nueva al álbum correcto cuando el país identifica el contenedor', () => {
    const index = buildAlbumIndex([
      coin({ id: 'imp', case_location: 'Álbum 1 · Hoja 1', country: 'Imperio Romano', import_source: 'romanos/Denarios imperio' }),
      coin({ id: 'rep', case_location: 'Álbum 1 · Hoja 1', country: 'República Romana', import_source: 'romanos/Denarios república' }),
      coin({ id: 'nueva', case_location: 'Álbum 1 · Hoja 1', country: 'Imperio Romano' }),
    ])

    const imperio = index.albums.find((album) => album.label === 'Álbum 1 · Imperio Romano')!
    const republica = index.albums.find((album) => album.label === 'Álbum 1 · República Romana')!
    expect(imperio.count).toBe(2)
    expect(republica.count).toBe(1)
    expect(index.albums.some((album) => album.label.includes('Sin origen'))).toBe(false)
  })

  it('prepara el contenedor y el siguiente número al añadir una pieza', () => {
    const index = buildAlbumIndex([
      coin({ id: 'a', case_location: 'Estuche 1 · Bandeja 1', inventory_number: '1', country: 'Imperio Romano', import_source: 'romanos/Estuche 1' }),
      coin({ id: 'b', case_location: 'Estuche 1 · Bandeja 2', inventory_number: '9', country: 'Imperio Romano', import_source: 'romanos/Estuche 1' }),
      coin({ id: 'c', case_location: 'Estuche 1 · Bandeja 2', inventory_number: '10', country: 'Imperio Romano', import_source: 'romanos/Estuche 1' }),
    ])

    const seed = nextAlbumSeed(index.albums[0])
    expect(seed.container).toBe('Estuche 1 · Bandeja 2')
    expect(seed.inventoryNumber).toBe('11')
    expect(seed.country).toBe('Imperio Romano')
    expect(seed.numismaticaType).toBe('moneda')
  })

  it('prepara medallas cuando el álbum solo contiene medallas', () => {
    const index = buildAlbumIndex([
      coin({ id: 'm', numismatica_type: 'medalla', medal_location: 'Cajón 2', import_source: 'medallas/Cajón 2' }),
    ])
    const seed = nextAlbumSeed(index.albums[0])
    expect(seed.numismaticaType).toBe('medalla')
    expect(seed.container).toBe('Cajón 2')
    expect(seed.inventoryNumber).toBe('1')
  })

  it('renombra el contenedor sin perder la hoja o la bandeja', () => {
    expect(renameContainerLabel('Álbum 1 · Hoja 2', 'Álbum romano')).toBe('Álbum romano · Hoja 2')
    expect(renameContainerLabel('Estuche 1 · Bandeja 5 · #12', 'Estuche A')).toBe('Estuche A · Bandeja 5 · #12')
    expect(renameContainerLabel('Varios países', 'Mundo')).toBe('Mundo')
    expect(renameContainerLabel('Álbum 1 · Hoja 2', '   ')).toBe('Álbum 1 · Hoja 2')
  })

  it('reconoce la unidad de página', () => {
    expect(pageUnitOf('Álbum 1 · Hoja 2')).toBe('hoja')
    expect(pageUnitOf('Estuche 1 · Bandeja 3')).toBe('bandeja')
    expect(pageUnitOf('Caja 1 · Página 4')).toBe('página')
    expect(pageUnitOf('Varios países')).toBeUndefined()
  })
})
