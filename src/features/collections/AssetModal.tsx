import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { AssetCategory, AssetItem } from '@/types'
import { createAsset, updateAsset } from './assetsService'
import { compressImageToWebP } from '@/utils/imageCompression'
import { getHistoricalEraFromYear } from '@/utils/historicalEras'
import { resolveOwnerName } from '@/utils/owners'
import { useOwners } from '@/features/owners/OwnerProvider'
import { ensureOwnerByName } from '@/features/owners/ownersService'
import OwnerPicker from '@/features/owners/OwnerPicker'
import AiAssetAssistant from '@/features/ai/AiAssetAssistant'
import { applyGenericSuggestions, applyNumismaticaSuggestions } from '@/features/ai/aiFields'
import type { AiFieldSuggestion, AiMarketValue } from '@/features/ai/types'
import PrivateStorageImage from '@/components/ui/PrivateStorageImage'
import { useFocusTrap } from '@/hooks/useFocusTrap'
import { NumismaticaFields } from './NumismaticaFields'
import { ASSET_CATEGORIES } from './assetCategories'
import {
  buildCoinName,
  buildMedalName,
  convertToEuro,
  getEraFromYear,
  getMidpointYearFromValues,
  getPrimaryYearFromValues,
  getRulerSuggestion,
  getYearLabelFromValues,
  parseAmountText,
  parseYearRangeText,
  roundEuro,
} from './numismaticaMeta'
import { normalizePosition } from './numismaticaUi'

const QUICK_TAGS = ['ORO', 'PLATA', 'COBRE', 'BRONCE', 'ACERO', 'MADERA', 'CUERO', 'PLÁSTICO', 'ÉPOCA ROMANA', 'EDAD MEDIA', 'SIGLO XVIII', 'SIGLO XIX', 'SIGLO XX', 'ESPAÑA', 'CARLOS IV', 'FELIPE II', 'TRAJANO', 'EXCELENTE', 'BUEN ESTADO']
const NUMISMATICA_QUICK_TAGS = ['RARA', 'ESCASA', 'S/C', 'AGUJERO', 'CANTO ESTRIADO', 'INVERTIDA', 'VARIANTE', 'DEFECTO', 'REPASADA', 'CONJUNTO', 'MBC', 'EBC']
const MATERIAL_TAGS = ['ORO', 'PLATA', 'COBRE', 'BRONCE', 'ACERO', 'MADERA', 'CUERO', 'PLÁSTICO']
const inputClass = 'w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-teal-500 focus:outline-none focus:ring-2 focus:ring-teal-500/20'
const AI_FIELD_CLASS = 'border-amber-500/70 ring-2 ring-amber-500/30 bg-amber-950/10'

export interface AssetModalDefaults {
  albumLabel?: string
  container?: string
  inventoryNumber?: string
  country?: string
  numismaticaType?: 'moneda' | 'medalla'
}

interface AssetModalProps {
  isOpen: boolean
  assetToEdit: AssetItem | null
  existingTags?: string[]
  owners: string[]
  defaultOwner: string
  defaultCategory?: AssetCategory
  /** Datos de partida al añadir una pieza desde un álbum o contenedor. */
  newAssetDefaults?: AssetModalDefaults | null
  storageUsedBytes: number
  storageFreeBytes: number
  numismaticaSuggestions?: Record<string, string[]>
  onClose: () => void
  onSaved?: (category: AssetCategory) => void
}

function emptyNumismaticaData(): Record<string, string> {
  return {
    value: '',
    market_value: '',
    value_source: '',
    purchase_price: '',
    purchase_price_original: '',
    purchase_currency: 'EUR',
    purchase_year: '',
    acquisition_source: '',
    numismatica_type: 'moneda',
    medal_motive: '',
    medal_year: '',
    medal_size_mm: '',
    medal_name_override: '',
    acquisition_operation: '',
    medal_location: '',
    obverse_info: '',
    reverse_info: '',
    era: '',
    creation_year_range: '',
    reference_book: '',
    reference_book_value: '',
    reference_book_value_original: '',
    reference_book_currency: 'EUR',
    empire_reign: '',
    ruler: '',
    country: '',
    mint: '',
    mint_mark: '',
    weight_grams: '',
    diameter_mm: '',
    inventory_number: '',
    catalog_reference: '',
    manufacturing_place: '',
    case_location: '',
    case_number: '',
    denomination: '',
    material: '',
    conservationState: '',
    added_date: '',
    year_mode: 'single',
    year_value: '',
    year_era: 'ad',
    range_start: '',
    range_end: '',
    range_start_era: 'ad',
    range_end_era: 'ad',
    range_legacy_text: '',
    name_override: '',
  }
}

function toInputValue(value?: number | string | null): string {
  return value === undefined || value === null ? '' : String(value)
}

function parseNumber(value: string | undefined): number | undefined {
  return parseAmountText(value)
}

function deriveMaterial(tags: string[]): string {
  return tags.find((tag) => MATERIAL_TAGS.includes(tag.toLocaleUpperCase())) ?? ''
}

function toDateInput(value: unknown): string {
  if (!value) return ''
  const timestamp = value as { toDate?: () => Date }
  if (typeof timestamp.toDate === 'function') return timestamp.toDate().toISOString().slice(0, 10)
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  if (typeof value === 'string') return value.slice(0, 10)
  return ''
}

function buildNumismaticaData(asset: AssetItem): Record<string, string> {
  const base = emptyNumismaticaData()
  const rangeText = asset.creation_year_range?.trim() ?? ''
  const parsedRange = rangeText ? parseYearRangeText(rangeText) : {}
  const hasParsedRange = parsedRange.start !== undefined || parsedRange.end !== undefined
  const useRange = Boolean(rangeText)
  const signedYear = asset.year
  const start = useRange ? parsedRange.start : signedYear
  const end = useRange ? parsedRange.end : signedYear

  const values: Record<string, string> = {
    ...base,
    value: toInputValue(asset.value),
    market_value: toInputValue(asset.market_value ?? asset.currentValue),
    value_source: asset.value_source || '',
    purchase_price: toInputValue(asset.purchase_price ?? asset.acquisitionPrice),
    purchase_price_original: toInputValue(asset.purchase_price_original),
    purchase_currency: asset.purchase_currency || 'EUR',
    purchase_year: toInputValue(asset.purchase_year ?? asset.acquisitionYear),
    acquisition_source: asset.acquisition_source || '',
    numismatica_type: asset.numismatica_type === 'medalla' ? 'medalla' : 'moneda',
    medal_motive: asset.medal_motive || '',
    medal_year: asset.numismatica_type === 'medalla' && signedYear !== undefined ? String(signedYear) : '',
    medal_size_mm: toInputValue(asset.medal_size_mm),
    acquisition_operation: asset.acquisition_operation || '',
    medal_location: asset.medal_location || '',
    obverse_info: asset.obverse_info || '',
    reverse_info: asset.reverse_info || '',
    era: asset.era || '',
    creation_year_range: rangeText,
    reference_book: asset.reference_book || '',
    reference_book_value: toInputValue(asset.reference_book_value),
    reference_book_value_original: toInputValue(asset.reference_book_value_original),
    reference_book_currency: asset.reference_book_currency || 'EUR',
    empire_reign: asset.empire_reign || '',
    ruler: asset.ruler || '',
    country: asset.country || '',
    mint: asset.mint || '',
    mint_mark: asset.mint_mark || '',
    weight_grams: asset.weight_grams || '',
    diameter_mm: asset.diameter_mm || '',
    inventory_number: normalizePosition(asset.inventory_number || asset.case_number),
    catalog_reference: asset.catalog_reference || '',
    manufacturing_place: asset.manufacturing_place || '',
    case_location: asset.case_location || '',
    case_number: asset.case_number || '',
    denomination: asset.denomination || '',
    material: asset.material || '',
    conservationState: asset.conservationState || '',
    added_date: asset.added_date || toDateInput(asset.createdAt),
    year_mode: useRange ? 'range' : 'single',
    year_value: !useRange && signedYear !== undefined ? String(Math.abs(signedYear)) : '',
    year_era: signedYear !== undefined && signedYear < 0 ? 'bc' : 'ad',
    range_start: useRange && start !== undefined ? String(Math.abs(start)) : '',
    range_end: useRange && end !== undefined ? String(Math.abs(end)) : '',
    range_start_era: useRange && start !== undefined && start < 0 ? 'bc' : 'ad',
    range_end_era: useRange && end !== undefined && end < 0 ? 'bc' : 'ad',
    range_legacy_text: useRange && !hasParsedRange ? rangeText : '',
  }

  const generated = values.numismatica_type === 'medalla'
    ? buildMedalName(values.medal_motive)
    : buildCoinName({
      denomination: values.denomination,
      ruler: values.ruler,
      material: values.material,
      yearLabel: getYearLabelFromValues(values),
    })
  if (values.numismatica_type === 'medalla') {
    values.medal_name_override = asset.name && asset.name !== generated ? asset.name : ''
  } else {
    values.name_override = asset.name && asset.name !== generated ? asset.name : ''
  }
  return values
}

const YEAR_FIELDS = new Set([
  'year_mode', 'year_value', 'year_era', 'range_start', 'range_end', 'range_start_era', 'range_end_era',
])

/**
 * When the original amount or its currency changes, the euro field is
 * recalculated. The user can still overwrite the euro amount afterwards.
 */
const CURRENCY_CONVERSIONS: Record<string, { amountField: string; currencyField: string; euroField: string }> = {
  purchase_price_original: { amountField: 'purchase_price_original', currencyField: 'purchase_currency', euroField: 'purchase_price' },
  purchase_currency: { amountField: 'purchase_price_original', currencyField: 'purchase_currency', euroField: 'purchase_price' },
  reference_book_value_original: { amountField: 'reference_book_value_original', currencyField: 'reference_book_currency', euroField: 'reference_book_value' },
  reference_book_currency: { amountField: 'reference_book_value_original', currencyField: 'reference_book_currency', euroField: 'reference_book_value' },
}

export default function AssetModal({
  isOpen,
  assetToEdit,
  existingTags = [],
  owners,
  defaultOwner,
  defaultCategory = 'objetos',
  newAssetDefaults,
  storageUsedBytes,
  storageFreeBytes,
  numismaticaSuggestions,
  onClose,
  onSaved,
}: AssetModalProps) {
  const [name, setName] = useState('')
  const [owner, setOwner] = useState('')
  const { resolveName, ownerIdForName } = useOwners()
  const [category, setCategory] = useState<AssetCategory>(defaultCategory)
  const [year, setYear] = useState('')
  const [placeOfOrigin, setPlaceOfOrigin] = useState('')
  const [brandOrAuthor, setBrandOrAuthor] = useState('')
  const [tags, setTags] = useState<string[]>([])
  const [tagInput, setTagInput] = useState('')
  const [currentValue, setCurrentValue] = useState('')
  const [valueSource, setValueSource] = useState('')
  const [aiFields, setAiFields] = useState<Set<string>>(new Set())
  const [acquisitionPrice, setAcquisitionPrice] = useState('')
  const [notes, setNotes] = useState('')
  const [photos, setPhotos] = useState<string[]>([])
  const [photoMenuOpen, setPhotoMenuOpen] = useState(false)
  const [isCoarsePointer, setIsCoarsePointer] = useState(false)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    const query = window.matchMedia('(pointer: coarse)')
    const update = () => setIsCoarsePointer(query.matches)
    update()
    query.addEventListener?.('change', update)
    return () => query.removeEventListener?.('change', update)
  }, [])
  const [numismaticaData, setNumismaticaData] = useState<Record<string, string>>(emptyNumismaticaData)
  const [eraTouched, setEraTouched] = useState(false)
  const [rulerTouched, setRulerTouched] = useState(false)
  const [isCompressing, setIsCompressing] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [compressStatus, setCompressStatus] = useState('')
  const trapRef = useFocusTrap<HTMLDivElement>(isOpen, onClose)

  const isNumismatica = category === 'numismatica'
  const isMedal = isNumismatica && numismaticaData.numismatica_type === 'medalla'
  const quickTags = isNumismatica ? NUMISMATICA_QUICK_TAGS : QUICK_TAGS
  const tagSuggestions = useMemo(() => Array.from(new Set([...quickTags, ...existingTags])).filter((tag) => tag.trim()), [existingTags, quickTags])
  const detectedEra = useMemo(() => (year ? getHistoricalEraFromYear(Number(year)) : undefined), [year])

  const coinYearLabel = useMemo(() => getYearLabelFromValues(numismaticaData), [numismaticaData])
  const generatedCoinName = useMemo(() => buildCoinName({
    denomination: numismaticaData.denomination,
    ruler: numismaticaData.ruler,
    material: numismaticaData.material,
    yearLabel: coinYearLabel,
  }), [numismaticaData.denomination, numismaticaData.ruler, numismaticaData.material, coinYearLabel])
  const generatedMedalName = useMemo(() => buildMedalName(numismaticaData.medal_motive), [numismaticaData.medal_motive])
  const activeNameOverride = isMedal ? numismaticaData.medal_name_override : numismaticaData.name_override
  const effectiveName = isNumismatica
    ? (activeNameOverride?.trim() || (isMedal ? generatedMedalName : generatedCoinName))
    : name

  useEffect(() => {
    if (!isOpen) return

    setTagInput('')
    setErrorMsg('')
    setCompressStatus('')
    setPhotoMenuOpen(false)
    setAiFields(new Set())
    setEraTouched(Boolean(assetToEdit?.era))
    setRulerTouched(Boolean(assetToEdit?.ruler))

    if (!assetToEdit) {
      setName('')
      setOwner('')
      setCategory(defaultCategory)
      setYear('')
      setPlaceOfOrigin('')
      setBrandOrAuthor('')
      setTags([])
      setCurrentValue('')
      setValueSource('')
      setAcquisitionPrice('')
      setNotes('')
      setPhotos([])
      const seededNumismatica: Record<string, string> = {
        ...emptyNumismaticaData(),
        added_date: new Date().toISOString().slice(0, 10),
      }
      if (newAssetDefaults?.container) {
        seededNumismatica.case_location = newAssetDefaults.container
        seededNumismatica.medal_location = newAssetDefaults.container
      }
      if (newAssetDefaults?.inventoryNumber) {
        seededNumismatica.inventory_number = normalizePosition(newAssetDefaults.inventoryNumber)
      }
      if (newAssetDefaults?.country) seededNumismatica.country = newAssetDefaults.country
      if (newAssetDefaults?.numismaticaType) seededNumismatica.numismatica_type = newAssetDefaults.numismaticaType
      setNumismaticaData(seededNumismatica)
      return
    }

    // Los campos genéricos que antes se volcaban como etiquetas ahora tienen
    // campo propio; el resto se mantiene para no perder datos antiguos.
    const legacyTags = assetToEdit.category === 'numismatica'
      ? []
      : [assetToEdit.material, assetToEdit.historicalEra, assetToEdit.country, assetToEdit.ruler, assetToEdit.mint, assetToEdit.denomination, assetToEdit.conservationState]
        .filter((tag): tag is string => Boolean(tag?.trim()))

    setName(assetToEdit.name)
    setOwner(resolveName(assetToEdit.ownerId, assetToEdit.owner))
    setCategory(assetToEdit.category || defaultCategory)
    setYear(toInputValue(assetToEdit.year))
    setPlaceOfOrigin(assetToEdit.placeOfOrigin || assetToEdit.country || '')
    setBrandOrAuthor(assetToEdit.brandOrAuthor || '')
    setTags(Array.from(new Set([...(assetToEdit.tags ?? []), ...legacyTags])))
    setCurrentValue(toInputValue(assetToEdit.currentValue))
    setValueSource(assetToEdit.value_source || '')
    setAcquisitionPrice(toInputValue(assetToEdit.acquisitionPrice))
    setNotes(assetToEdit.notes || '')
    setPhotos(assetToEdit.photos || [])
    setNumismaticaData(buildNumismaticaData(assetToEdit))
  }, [assetToEdit, defaultCategory, isOpen, resolveName, newAssetDefaults])

  if (!isOpen) return null

  const addTag = (raw: string) => {
    const value = raw.trim().replace(/[,;]+$/, '').trim()
    if (value && !tags.some((tag) => tag.toLocaleLowerCase() === value.toLocaleLowerCase())) {
      setTags((current) => [...current, value])
    }
    setTagInput('')
  }

  const handleNumismaticaChange = (field: string, value: string) => {
    const next = { ...numismaticaData, [field]: value }
    if (field === 'inventory_number') next[field] = value.replace(/^#\s*/, '')

    const conversion = CURRENCY_CONVERSIONS[field]
    if (conversion) {
      const original = parseNumber(next[conversion.amountField])
      if (original !== undefined) {
        const currency = next[conversion.currencyField] || 'EUR'
        next[conversion.euroField] = String(roundEuro(convertToEuro(original, currency)))
      }
    }

    if (field === 'numismatica_type') {
      setNumismaticaData(next)
      return
    }
    if (field === 'era') {
      setEraTouched(true)
      setNumismaticaData(next)
      return
    }
    if (field === 'ruler' || field === 'empire_reign') {
      setRulerTouched(true)
      setNumismaticaData(next)
      return
    }
    if (YEAR_FIELDS.has(field) && next.numismatica_type !== 'medalla') {
      const midpoint = getMidpointYearFromValues(next)
      if (!eraTouched) {
        const era = getEraFromYear(midpoint)
        if (era) next.era = era
      }
      if (!rulerTouched) {
        const suggestion = getRulerSuggestion(midpoint)
        if (suggestion) {
          next.ruler = suggestion.ruler
          next.empire_reign = suggestion.empire
        }
      }
    }
    setNumismaticaData(next)
  }

  const handleAutoFill = () => {
    const midpoint = getMidpointYearFromValues(numismaticaData)
    const era = getEraFromYear(midpoint)
    const suggestion = getRulerSuggestion(midpoint)
    setNumismaticaData((current) => ({
      ...current,
      era: era ?? current.era,
      ruler: suggestion?.ruler ?? current.ruler,
      empire_reign: suggestion?.empire ?? current.empire_reign,
    }))
    setEraTouched(false)
    setRulerTouched(false)
  }

  const hasExistingValue = isNumismatica
    ? Boolean(numismaticaData.market_value.trim())
    : Boolean(currentValue.trim())

  const aiFieldClass = (field: string) => (aiFields.has(field) ? ` ${AI_FIELD_CLASS}` : '')

  const buildAiDetails = () => {
    if (isNumismatica) {
      return [
        numismaticaData.denomination,
        numismaticaData.ruler,
        numismaticaData.material,
        numismaticaData.country,
        numismaticaData.mint,
        numismaticaData.era,
        getYearLabelFromValues(numismaticaData),
        numismaticaData.obverse_info,
        numismaticaData.reverse_info,
      ].filter(Boolean).join(' · ')
    }
    return [name, brandOrAuthor, year, placeOfOrigin, tags.join(', '), notes].filter(Boolean).join(' · ')
  }

  const applyAiFields = (fields: AiFieldSuggestion[]) => {
    const suggestedNotes = fields.find((field) => field.field === 'notes' && field.confidence >= 0.55)?.value
    if (isNumismatica) {
      const result = applyNumismaticaSuggestions(fields, numismaticaData, isMedal ? 'medalla' : 'moneda')
      setNumismaticaData(result.next)
      setAiFields(new Set(result.applied))
      if (result.next.numismatica_type !== numismaticaData.numismatica_type) {
        setEraTouched(false)
        setRulerTouched(false)
      }
      let applied = result.applied.length
      if (suggestedNotes && !notes.trim()) {
        setNotes(suggestedNotes)
        setAiFields((current) => new Set([...current, 'notes']))
        applied++
      }
      return applied
    }

    const result = applyGenericSuggestions(fields, { name, brandOrAuthor, year, placeOfOrigin, tags, notes })
    setName(result.next.name)
    setBrandOrAuthor(result.next.brandOrAuthor)
    setYear(result.next.year)
    setPlaceOfOrigin(result.next.placeOfOrigin)
    setTags(result.next.tags)
    setNotes(result.next.notes)
    setAiFields(new Set(result.applied))
    return result.applied.length
  }

  const applyAiValue = (value: AiMarketValue) => {
    const source = [
      value.sourceSummary,
      value.sources.length ? `${value.sources.length} fuente(s)` : '',
      value.date,
    ].filter(Boolean).join(' · ')
    if (isNumismatica) {
      setNumismaticaData((current) => ({
        ...current,
        market_value: String(Math.round(value.amount)),
        value_source: source,
      }))
      setAiFields((current) => new Set([...current, 'market_value', 'value_source']))
      return
    }
    setCurrentValue(String(Math.round(value.amount)))
    setValueSource(source)
    setAiFields((current) => new Set([...current, 'currentValue', 'value_source']))
  }

  const openPhotoOptions = () => {
    if (isCompressing) return
    if (isCoarsePointer) setPhotoMenuOpen((open) => !open)
    else galleryInputRef.current?.click()
  }

  const pickPhoto = (source: 'camera' | 'gallery') => {
    setPhotoMenuOpen(false)
    const input = source === 'camera' ? cameraInputRef.current : galleryInputRef.current
    input?.click()
  }

  const handlePhotoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    if (!event.target.files?.length) return
    setIsCompressing(true)
    setCompressStatus('Comprimiendo imágenes a WebP…')
    try {
      const results = []
      for (const file of Array.from(event.target.files)) {
        results.push(await compressImageToWebP(file, 1280, 0.8))
      }
      const uploaded = results.map((result) => result.base64)
      const compressedKB = results.reduce((total, result) => total + result.compressedSizeKB, 0)
      setPhotos((current) => [...current, ...uploaded])
      setCompressStatus(`${uploaded.length} foto(s) comprimidas: ${compressedKB} KiB en total. Se subirán a Storage al guardar.`)
    } catch (error) {
      setErrorMsg(`No se pudo procesar la imagen: ${error instanceof Error ? error.message : 'Error desconocido'}`)
    } finally {
      setIsCompressing(false)
      event.target.value = ''
    }
  }

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()

    if (isNumismatica && isMedal && !numismaticaData.medal_motive.trim() && !numismaticaData.medal_name_override.trim()) {
      setErrorMsg('Indica el motivo de la medalla o escribe un nombre personalizado.')
      return
    }
    if (isNumismatica && !isMedal && !numismaticaData.denomination.trim() && !numismaticaData.name_override.trim()) {
      setErrorMsg('Indica la denominación de la moneda (denario, 8 reales, peseta…) o escribe un nombre personalizado.')
      return
    }
    if (!isNumismatica && !name.trim()) {
      setErrorMsg('Escribe el nombre del bien.')
      return
    }

    let ownerEntity: { id: string; name: string }
    try {
      const ownerName = resolveOwnerName(owner, owners, defaultOwner)
      const knownOwnerId = ownerIdForName(ownerName)
      ownerEntity = knownOwnerId ? { id: knownOwnerId, name: ownerName } : await ensureOwnerByName(ownerName)
    } catch (error) {
      setErrorMsg(`No se pudo guardar el propietario: ${error instanceof Error ? error.message : 'Error desconocido'}`)
      return
    }

    setIsLoading(true)
    setErrorMsg('')
    const num = numismaticaData
    const isMedalAsset = isNumismatica && num.numismatica_type === 'medalla'
    const yearNumber = parseNumber(year)
    const tagsList = Array.from(new Set(tags.map((tag) => tag.trim()).filter(Boolean)))
    const marketValue = parseNumber(num.market_value)
    const nominalValue = parseNumber(num.value)
    const purchasePrice = parseNumber(num.purchase_price)
    const medalYear = parseNumber(num.medal_year)
    const inventoryPosition = isNumismatica ? normalizePosition(num.inventory_number || num.case_number) : ''
    const originalInventory = normalizePosition(assetToEdit?.inventory_number)
    const originalPosition = normalizePosition(assetToEdit?.case_number)
    // Si una ficha antigua tenía una posición realmente distinta del inventario,
    // se conserva al guardar para no perder ese dato.
    const keepLegacyPosition = Boolean(originalInventory && originalPosition && originalPosition !== originalInventory)
    const medalSize = num.medal_size_mm.trim()
    const rangeMode = num.year_mode === 'range'
    const coinPrimaryYear = getPrimaryYearFromValues(num) ?? assetToEdit?.year
    const coinMidpointYear = getMidpointYearFromValues(num) ?? assetToEdit?.year
    const coinRangeLabel = getYearLabelFromValues(num)
    const coinName = (num.name_override?.trim() || buildCoinName({
      denomination: num.denomination,
      ruler: num.ruler,
      material: num.material,
      yearLabel: coinRangeLabel,
    })).trim()
    const medalName = (num.medal_name_override?.trim() || buildMedalName(num.medal_motive)).trim()
    const genericOrigin = placeOfOrigin.trim()
    const numismaticaCountry = isNumismatica ? num.country.trim() : ''
    const numismaticaPlace = isNumismatica ? (num.mint.trim() || numismaticaCountry) : ''
    const creationYearRange = isMedalAsset
      ? undefined
      : isNumismatica
        ? rangeMode
          ? (coinRangeLabel || num.range_legacy_text || assetToEdit?.creation_year_range || '')
          : ''
        : (assetToEdit?.creation_year_range ?? '')
    const historicalEra = isMedalAsset
      ? ''
      : isNumismatica
        ? (num.era.trim() || getEraFromYear(coinMidpointYear) || getHistoricalEraFromYear(coinPrimaryYear) || assetToEdit?.historicalEra || '')
        : (getHistoricalEraFromYear(yearNumber) || assetToEdit?.historicalEra || '')

    const payload: Omit<AssetItem, 'id' | 'createdAt' | 'updatedAt'> = {
      name: isNumismatica ? (isMedalAsset ? medalName : coinName) : name.trim(),
      owner: ownerEntity.name,
      ownerId: ownerEntity.id,
      category: isNumismatica ? 'numismatica' : category,
      tags: tagsList,
      description: assetToEdit?.description ?? '',
      brandOrAuthor: isNumismatica ? (assetToEdit?.brandOrAuthor ?? '') : brandOrAuthor.trim(),
      year: isNumismatica ? (isMedalAsset ? medalYear : coinPrimaryYear) : yearNumber,
      historicalEra,
      country: isNumismatica ? numismaticaCountry : (genericOrigin || assetToEdit?.country || ''),
      placeOfOrigin: isNumismatica ? numismaticaPlace : (genericOrigin || assetToEdit?.placeOfOrigin || ''),
      ruler: isMedalAsset ? undefined : isNumismatica ? num.ruler.trim() : (assetToEdit?.ruler ?? ''),
      mint: isMedalAsset ? undefined : isNumismatica ? num.mint.trim() : (assetToEdit?.mint ?? ''),
      denomination: isMedalAsset ? undefined : isNumismatica ? num.denomination.trim() : (assetToEdit?.denomination ?? ''),
      conservationState: isMedalAsset ? undefined : isNumismatica ? num.conservationState.trim() : (assetToEdit?.conservationState ?? ''),
      material: isNumismatica ? num.material.trim() : (assetToEdit?.material ?? deriveMaterial(tagsList)),
      acquisitionYear: isMedalAsset ? undefined : isNumismatica ? parseNumber(num.purchase_year) : assetToEdit?.acquisitionYear,
      acquisitionPrice: isNumismatica ? (purchasePrice ?? assetToEdit?.acquisitionPrice) : parseNumber(acquisitionPrice),
      currentValue: isMedalAsset
        ? undefined
        : isNumismatica
          ? (marketValue ?? nominalValue ?? assetToEdit?.currentValue)
          : parseNumber(currentValue),
      notes: notes.trim(),
      photos,
      photoSizesBytes: assetToEdit?.photoSizesBytes ?? [],

      // Numismática fields (kept in the same Firestore document as generic assets)
      numismatica_type: isNumismatica ? (isMedalAsset ? 'medalla' : 'moneda') : undefined,
      medal_motive: isMedalAsset ? num.medal_motive.trim() : undefined,
      medal_size_mm: isMedalAsset ? medalSize : undefined,
      acquisition_operation: isNumismatica ? num.acquisition_operation.trim() : (assetToEdit?.acquisition_operation ?? ''),
      acquisition_source: isNumismatica ? num.acquisition_source.trim() : (assetToEdit?.acquisition_source ?? ''),
      medal_location: isMedalAsset ? num.medal_location.trim() : undefined,
      value: isMedalAsset ? undefined : isNumismatica ? nominalValue : assetToEdit?.value,
      market_value: isMedalAsset ? undefined : isNumismatica ? marketValue : assetToEdit?.market_value,
      value_source: isMedalAsset ? undefined : isNumismatica ? num.value_source.trim() : valueSource,
      purchase_price: isNumismatica ? purchasePrice : assetToEdit?.purchase_price,
      purchase_price_original: isNumismatica ? parseNumber(num.purchase_price_original) : assetToEdit?.purchase_price_original,
      purchase_currency: isNumismatica ? (num.purchase_currency || 'EUR') : (assetToEdit?.purchase_currency ?? ''),
      purchase_year: isNumismatica ? parseNumber(num.purchase_year) : assetToEdit?.purchase_year,
      obverse_info: isNumismatica ? num.obverse_info.trim() : (assetToEdit?.obverse_info ?? ''),
      reverse_info: isNumismatica ? num.reverse_info.trim() : (assetToEdit?.reverse_info ?? ''),
      era: isMedalAsset ? undefined : isNumismatica ? num.era.trim() : (assetToEdit?.era ?? ''),
      creation_year_range: creationYearRange,
      reference_book: isMedalAsset ? undefined : isNumismatica ? num.reference_book.trim() : (assetToEdit?.reference_book ?? ''),
      reference_book_value: isMedalAsset ? undefined : isNumismatica ? parseNumber(num.reference_book_value) : assetToEdit?.reference_book_value,
      reference_book_value_original: isMedalAsset ? undefined : isNumismatica ? parseNumber(num.reference_book_value_original) : assetToEdit?.reference_book_value_original,
      reference_book_currency: isMedalAsset ? undefined : isNumismatica ? (num.reference_book_currency || 'EUR') : (assetToEdit?.reference_book_currency ?? ''),
      empire_reign: isMedalAsset ? undefined : isNumismatica ? num.empire_reign.trim() : (assetToEdit?.empire_reign ?? ''),
      manufacturing_place: isMedalAsset ? undefined : isNumismatica ? num.manufacturing_place.trim() : (assetToEdit?.manufacturing_place ?? ''),
      mint_mark: isMedalAsset ? undefined : isNumismatica ? num.mint_mark.trim() : (assetToEdit?.mint_mark ?? ''),
      weight_grams: isNumismatica ? num.weight_grams.trim() : (assetToEdit?.weight_grams ?? ''),
      diameter_mm: isMedalAsset ? undefined : isNumismatica ? num.diameter_mm.trim() : (assetToEdit?.diameter_mm ?? ''),
      inventory_number: isNumismatica ? inventoryPosition : (assetToEdit?.inventory_number ?? ''),
      catalog_reference: isNumismatica ? num.catalog_reference.trim() : (assetToEdit?.catalog_reference ?? ''),
      case_location: isMedalAsset ? undefined : isNumismatica ? num.case_location.trim() : (assetToEdit?.case_location ?? ''),
      // `case_number` era un duplicado del inventario; se iguala para no dejar
      // valores viejos con «#» en fichas que se vuelven a guardar.
      case_number: isNumismatica
        ? (isMedalAsset
          ? (assetToEdit?.case_number ?? '')
          : keepLegacyPosition ? (assetToEdit?.case_number ?? '') : inventoryPosition)
        : (assetToEdit?.case_number ?? ''),
      added_date: isNumismatica
        ? (num.added_date || assetToEdit?.added_date || toDateInput(assetToEdit?.createdAt) || new Date().toISOString().slice(0, 10))
        : assetToEdit?.added_date,
    }

    try {
      if (assetToEdit) {
        await updateAsset(assetToEdit.id, payload, assetToEdit.photos ?? [], assetToEdit.photoSizesBytes ?? [])
      } else {
        await createAsset(payload)
      }
      if (onSaved) onSaved(category)
      else onClose()
    } catch (error) {
      setErrorMsg(`No se pudo guardar: ${error instanceof Error ? error.message : 'Error desconocido'}`)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-6">
      <div ref={trapRef} tabIndex={-1} className="my-auto max-h-[95vh] w-full max-w-6xl overflow-y-auto rounded-2xl border border-slate-700 bg-slate-900 p-5 shadow-2xl sm:p-7" role="dialog" aria-modal="true" aria-labelledby="asset-modal-title">
        <div className="mb-5 flex items-start justify-between gap-3 border-b border-slate-700 pb-4">
          <div>
            <h2 id="asset-modal-title" className="text-xl font-semibold text-slate-100">
              {assetToEdit
                ? `Editar ${assetToEdit.name}`
                : isNumismatica
                  ? (isMedal ? 'Añadir medalla' : 'Añadir moneda')
                  : 'Añadir bien'}
            </h2>
            <p className="mt-1 text-sm text-slate-400">
              {isNumismatica
                ? (isMedal
                  ? 'Ficha simplificada de medalla: motivo, año, material, tamaño, anverso/reverso y adquisición.'
                  : 'Ficha especial de numismática: los datos genéricos del bien se rellenan solos.')
                : 'Una ficha común para arte, relojes, electrónica y objetos diversos; usa etiquetas y campos reutilizables para sus características.'}
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="rounded-lg p-2 text-slate-400 hover:bg-slate-800 hover:text-white">✕</button>
        </div>

        {errorMsg && <p role="alert" className="mb-4 rounded-xl border border-red-900 bg-red-950/50 p-3 text-sm text-red-300">{errorMsg}</p>}

        {!assetToEdit && newAssetDefaults && (newAssetDefaults.albumLabel || newAssetDefaults.container) && (
          <div className="mb-4 rounded-xl border border-teal-900 bg-teal-950/40 px-3 py-2 text-xs text-teal-200">
            <span className="font-semibold">Añadir a {newAssetDefaults.albumLabel || newAssetDefaults.container}</span>
            {newAssetDefaults.container && (
              <span className="text-teal-300/80"> · contenedor «{newAssetDefaults.container}»</span>
            )}
            {newAssetDefaults.inventoryNumber && (
              <span className="text-teal-300/80"> · siguiente número {newAssetDefaults.inventoryNumber}</span>
            )}
            <span className="text-slate-400">. Puedes cambiarlo antes de guardar.</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="grid grid-cols-1 gap-x-6 gap-y-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
          <div className="space-y-5 lg:col-start-1 lg:row-start-1">
            {!isNumismatica && (
              <div>
                <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Nombre *{aiFields.has('name') && <span title="Rellenado por IA" className="ml-1 text-amber-300">✨</span>}</label>
                <input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Ej. Ordenador portátil Dell XPS, cuadro al óleo…" className={`${inputClass}${aiFieldClass('name')}`} />
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Categoría</label>
              <div className="flex flex-wrap gap-2">
                {ASSET_CATEGORIES.map((item) => (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => setCategory(item.value)}
                    className={`rounded-xl border px-3 py-2.5 text-left text-sm transition ${category === item.value ? 'border-teal-500 bg-teal-950/50 text-teal-200' : 'border-slate-700 bg-slate-950 text-slate-300 hover:border-slate-500'}`}
                  >
                    <span className="mr-2">{item.icon}</span>{item.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Propietario</label>
              <OwnerPicker
                owners={owners}
                value={owner || defaultOwner}
                defaultOwner={defaultOwner}
                onChange={setOwner}
              />
            </div>

            {!isNumismatica && (
              <>
                <div>
                  <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Marca / modelo / autor{aiFields.has('brandOrAuthor') && <span title="Rellenado por IA" className="ml-1 text-amber-300">✨</span>}</label>
                  <input value={brandOrAuthor} onChange={(event) => setBrandOrAuthor(event.target.value)} placeholder="Ej. Omega Seamaster, Sony, autor de la obra…" className={`${inputClass}${aiFieldClass('brandOrAuthor')}`} />
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Año{aiFields.has('year') && <span title="Rellenado por IA" className="ml-1 text-amber-300">✨</span>}</label>
                    <input type="number" value={year} onChange={(event) => setYear(event.target.value)} placeholder="Año de fabricación, creación o emisión" className={`${inputClass}${aiFieldClass('year')}`} />
                    {detectedEra && <p className="mt-1.5 text-xs text-teal-300">Época calculada: {detectedEra}</p>}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Lugar de origen{aiFields.has('placeOfOrigin') && <span title="Rellenado por IA" className="ml-1 text-amber-300">✨</span>}</label>
                    <input value={placeOfOrigin} onChange={(event) => setPlaceOfOrigin(event.target.value)} placeholder="País, región o lugar" className={`${inputClass}${aiFieldClass('placeOfOrigin')}`} />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Valor estimado (€){aiFields.has('currentValue') && <span title="Rellenado por IA" className="ml-1 text-amber-300">✨</span>}</label>
                    <input type="number" min="0" step="0.01" value={currentValue} onChange={(event) => setCurrentValue(event.target.value)} className={`${inputClass}${aiFieldClass('currentValue')}`} />
                  </div>
                  <div>
                    <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Precio de adquisición (€)</label>
                    <input type="number" min="0" step="0.01" value={acquisitionPrice} onChange={(event) => setAcquisitionPrice(event.target.value)} className={inputClass} />
                  </div>
                </div>
              </>
            )}

            {isNumismatica && (
              <NumismaticaFields
                values={numismaticaData}
                aiFields={aiFields}
                onChange={handleNumismaticaChange}
                suggestions={numismaticaSuggestions}
                namePreview={effectiveName}
                onAutoFill={handleAutoFill}
              />
            )}

            <section className="rounded-xl border border-slate-700 bg-slate-950/70 p-4">
              <div className="mb-2">
                <h3 className="text-sm font-semibold text-slate-200">
                  {isNumismatica ? 'Etiquetas: defectos, rarezas y variantes' : 'Etiquetas'}
                </h3>
                <p className="mt-0.5 text-xs text-slate-400">
                  {isNumismatica
                    ? 'Usa etiquetas para defectos, rarezas, variantes o conjuntos (agujero, canto estriado, rara…). Lo que no quepa, en comentarios.'
                    : 'Elige una sugerencia frecuente o escribe y pulsa Enter. Se guardan en una lista común para autocompletar futuros bienes.'}
                </p>
              </div>
              <div className="flex gap-2">
                <input
                  list="asset-tag-suggestions"
                  value={tagInput}
                  onChange={(event) => setTagInput(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ',') {
                      event.preventDefault()
                      addTag(tagInput)
                    }
                  }}
                  placeholder={isNumismatica ? 'Ej: rara, agujero, canto estriado…' : 'Material, época, autor, marca…'}
                  className={inputClass}
                />
                <datalist id="asset-tag-suggestions">{tagSuggestions.map((tag) => <option key={tag} value={tag} />)}</datalist>
                <button type="button" onClick={() => addTag(tagInput)} className="shrink-0 rounded-xl bg-teal-700 px-4 text-sm font-medium text-white hover:bg-teal-600">Añadir</button>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {quickTags.map((tag) => (
                  <button key={tag} type="button" onClick={() => addTag(tag)} disabled={tags.includes(tag)} className="rounded-full border border-slate-700 px-2.5 py-1 text-[11px] text-slate-300 hover:border-teal-600 hover:text-teal-200 disabled:opacity-35">{tag}</button>
                ))}
              </div>
              {tags.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {tags.map((tag) => (
                    <span key={tag} className="inline-flex items-center gap-1 rounded-full border border-teal-800 bg-teal-950/70 px-3 py-1 text-xs text-teal-200">
                      {tag}
                      <button type="button" aria-label={`Quitar ${tag}`} onClick={() => setTags((current) => current.filter((item) => item !== tag))} className="ml-1 text-teal-400 hover:text-white">×</button>
                    </span>
                  ))}
                </div>
              )}
            </section>
          </div>

          <aside className="space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-start">
            <div className="flex items-center justify-between gap-3">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-slate-400">Fotografías {isNumismatica && <span className="normal-case text-slate-500">(opcional)</span>}</label>
                <p className="mt-1 text-[11px] text-slate-500">La primera imagen es la principal.</p>
                <p className="mt-1 text-[10px] text-slate-500">Fotos guardadas: {formatStorageBytes(storageUsedBytes)} · margen estimado: {formatStorageBytes(storageFreeBytes)}</p>
              </div>
              <div className="relative shrink-0">
                <button
                  type="button"
                  onClick={openPhotoOptions}
                  disabled={isCompressing}
                  aria-haspopup={isCoarsePointer ? 'menu' : undefined}
                  aria-expanded={isCoarsePointer ? photoMenuOpen : undefined}
                  className="rounded-lg border border-slate-700 bg-slate-800 px-3 py-2 text-xs text-slate-200 transition hover:border-teal-600 disabled:opacity-60"
                >
                  {isCompressing ? 'Comprimiendo…' : 'Añadir fotos'}
                </button>
                <input
                  ref={cameraInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handlePhotoUpload}
                  disabled={isCompressing}
                  aria-hidden="true"
                  tabIndex={-1}
                  className="hidden"
                />
                <input
                  ref={galleryInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={handlePhotoUpload}
                  disabled={isCompressing}
                  aria-hidden="true"
                  tabIndex={-1}
                  className="hidden"
                />
                {photoMenuOpen && isCoarsePointer && (
                  <>
                  <div className="fixed inset-0 z-10" aria-hidden="true" onClick={() => setPhotoMenuOpen(false)} />
                  <div role="menu" aria-label="Añadir fotos" className="absolute right-0 z-20 mt-2 w-52 overflow-hidden rounded-xl border border-slate-700 bg-slate-900 p-1 shadow-xl">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => pickPhoto('camera')}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <span aria-hidden="true">📷</span> Hacer una foto
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => pickPhoto('gallery')}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                    >
                      <span aria-hidden="true">🖼️</span> Elegir de la galería
                    </button>
                  </div>
                  </>
                )}
              </div>
            </div>
            <div className={`flex items-center justify-center overflow-hidden rounded-2xl border border-slate-700 bg-slate-950 ${isNumismatica ? 'aspect-square w-32' : 'aspect-[4/3]'}`}>
              {photos[0] ? <PrivateStorageImage source={photos[0]} alt={effectiveName || 'Vista principal del bien'} className="h-full w-full object-contain" /> : <div className={`${isNumismatica ? 'text-3xl' : 'text-6xl'} text-slate-700`}>▧</div>}
            </div>
            {compressStatus && <p className="text-xs text-teal-300">{compressStatus}</p>}
            {photos.length > 0 && (
              <div className="grid grid-cols-4 gap-2">
                {photos.map((photo, index) => (
                  <div key={`${index}-${photo.slice(0, 24)}`} className={`relative aspect-square overflow-hidden rounded-lg border ${index === 0 ? 'border-emerald-500 ring-1 ring-emerald-500/40' : 'border-slate-700'}`}>
                    <PrivateStorageImage source={photo} alt={`Foto ${index + 1}`} className="h-full w-full object-cover" />
                    <button type="button" onClick={() => setPhotos((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label={`Eliminar foto ${index + 1}`} className="absolute right-1 top-1 rounded-full bg-black/75 px-2 text-white">×</button>
                    {index === 0 && <span className="absolute bottom-1 left-1 rounded bg-emerald-950/90 px-1.5 py-0.5 text-[9px] text-emerald-200">Principal</span>}
                  </div>
                ))}
              </div>
            )}

            <AiAssetAssistant
              category={category}
              numismaticaType={isMedal ? 'medalla' : 'moneda'}
              photos={photos}
              hasExistingValue={hasExistingValue}
              buildDetails={buildAiDetails}
              onApplyFields={applyAiFields}
              onApplyValue={applyAiValue}
              existingTags={tags}
              onAddSuggestedTag={addTag}
            />
          </aside>

          <div className="lg:col-start-1 lg:row-start-2">
            <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-slate-400">Comentarios / notas{aiFields.has('notes') && <span title="Rellenado por IA" className="ml-1 text-amber-300">✨</span>}</label>
            <textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className={`${inputClass}${aiFieldClass('notes')}`} />
          </div>

          <div className="flex justify-end gap-3 border-t border-slate-700 pt-4 lg:col-span-2">
            <button type="button" onClick={onClose} className="rounded-xl px-4 py-2 text-sm text-slate-300 hover:bg-slate-800">Cancelar</button>
            <button type="submit" disabled={isLoading || isCompressing} className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-600 disabled:opacity-50">
              {isLoading ? 'Guardando…' : isNumismatica ? (isMedal ? 'Guardar medalla' : 'Guardar moneda') : 'Guardar bien'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function formatStorageBytes(bytes: number) {
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GiB`
  return bytes < 1024 * 1024 ? `${(bytes / 1024).toFixed(0)} KiB` : `${(bytes / (1024 * 1024)).toFixed(1)} MiB`
}
