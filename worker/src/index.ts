/**
 * Proxy de IA para Legacy Manager.
 *
 * Mantiene la API key de Gemini fuera del navegador, valida la sesión de
 * Firebase, limita el uso diario/mensual y devuelve JSON estructurado para:
 *  - /analyze: autocompletar los campos de un bien a partir de 1-3 fotos.
 *  - /value:   estimar un rango de mercado con búsqueda web.
 *
 * Secretos necesarios:
 *   GEMINI_API_KEY       API key de Google AI Studio.
 *   FIREBASE_API_KEY     Web API key de Firebase (para validar el idToken).
 * Opcionales:
 *   GOOGLE_CSE_KEY + GOOGLE_CSE_CX  Búsqueda web propia si el tier de Gemini
 *                                   no permite Google Search grounding.
 *   AI_USAGE (KV)                   Medidor de uso y límites.
 */

interface Env {
  GEMINI_API_KEY: string
  FIREBASE_API_KEY: string
  GEMINI_MODEL?: string
  ALLOWED_ORIGINS?: string
  DAILY_ANALYZE_LIMIT?: string
  DAILY_VALUE_LIMIT?: string
  MONTHLY_LIMIT?: string
  GOOGLE_CSE_KEY?: string
  GOOGLE_CSE_CX?: string
  BRAVE_SEARCH_API_KEY?: string
  SERPAPI_KEY?: string
  AI_USAGE?: KVNamespace
}

type UsageKind = 'analyze' | 'value'

interface AiImage {
  mimeType: string
  data: string
}

interface AnalyzeBody {
  category?: string
  numismaticaType?: 'moneda' | 'medalla'
  images?: AiImage[]
}

interface ValueBody {
  category?: string
  name?: string
  details?: string
  images?: AiImage[]
}

interface AssistBody extends AnalyzeBody {
  name?: string
  details?: string
  estimateValue?: boolean
}

interface AiField {
  field: string
  value: string
  confidence: number
}

interface GeminiResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> }
    groundingMetadata?: {
      groundingChunks?: Array<{ web?: { title?: string; uri?: string } }>
      webSearchQueries?: string[]
    }
  }>
  error?: { message?: string }
}

class HttpError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://axgaldo.github.io',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
]

const ANALYZE_FIELDS: Record<string, string> = {
  generic: [
    'name (nombre corto y descriptivo)',
    'brandOrAuthor (marca, modelo o autor si se lee)',
    'year_signed (año; negativo si es a.C.)',
    'placeOfOrigin (país, región o ciudad de origen)',
    'country (país de origen si aplica)',
    'material (material visible)',
    'conservationState (estado de conservación aparente)',
    'tags (etiquetas separadas por comas: material, estilo, tipo...)',
    'notes (descripción breve de lo que se ve)',
  ].join('\n'),
  moneda: [
    'numismatica_type ("moneda")',
    'denomination (denario, as, 8 reales, peseta...)',
    'ruler (gobernante o autoridad emisora)',
    'material (oro, plata, bronce, cobre...)',
    'country (país o territorio de emisión)',
    'mint (ciudad o taller)',
    'mint_mark (marca de ceca o ensayador, solo si se lee)',
    'era (época histórica)',
    'empire_reign (imperio o reinado)',
    'obverse_info (leyenda y motivo del anverso)',
    'reverse_info (leyenda y motivo del reverso)',
    'conservationState (estado aparente)',
    'year_signed (año; negativo si es a.C.)',
    'year_range_text (rango legible, por ejemplo "117-138 d.C.")',
    'catalog_reference (solo si aparece impreso o es inequívoco)',
    'weight_grams (solo si hay referencia de escala)',
    'diameter_mm (solo si hay referencia de escala)',
  ].join('\n'),
  medalla: [
    'numismatica_type ("medalla")',
    'medal_motive (motivo o conmemoración)',
    'material (metal visible)',
    'country (país de origen)',
    'medal_size_mm (tamaño si hay referencia; si no, "varios tamaños")',
    'obverse_info (leyenda y motivo del anverso)',
    'reverse_info (leyenda y motivo del reverso)',
    'conservationState (estado aparente)',
    'year_signed (año; negativo si es a.C.)',
    'year_range_text (rango legible)',
  ].join('\n'),
}

const ANALYZE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    fields: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          field: { type: 'STRING' },
          value: { type: 'STRING' },
          confidence: { type: 'NUMBER' },
        },
        required: ['field', 'value', 'confidence'],
      },
    },
    notes: { type: 'STRING' },
  },
  required: ['fields'],
}

const VALUE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    amount: { type: 'NUMBER' },
    currency: { type: 'STRING' },
    low: { type: 'NUMBER' },
    high: { type: 'NUMBER' },
    sampleSize: { type: 'NUMBER' },
    confidence: { type: 'STRING' },
    sourceSummary: { type: 'STRING' },
    notes: { type: 'STRING' },
    sources: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          title: { type: 'STRING' },
          url: { type: 'STRING' },
        },
        required: ['title', 'url'],
      },
    },
  },
  required: ['amount', 'currency', 'confidence', 'sourceSummary', 'sources'],
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const cors = corsHeaders(request, env)
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (request.method !== 'POST') return json({ error: 'Método no permitido.' }, 405, cors)

    try {
      const url = new URL(request.url)
      const { uid } = await verifyFirebaseUser(request, env)

      if (url.pathname === '/analyze') {
        const body = await readJson<AnalyzeBody>(request)
        await assertWithinLimits(env, uid, 'analyze')
        const result = await analyze(env, body)
        const usage = await recordUsage(env, uid, 'analyze')
        return json({ result, usage }, 200, cors)
      }

      if (url.pathname === '/assist') {
        const body = await readJson<AssistBody>(request)
        await assertWithinLimits(env, uid, 'analyze')
        const analysis = await analyze(env, body)
        let value = null
        if (body.estimateValue) {
          await assertWithinLimits(env, uid, 'value')
          try {
            const query = buildSearchQueryFromFields(analysis.fields, body)
            const results = await webSearchAll(query, env)
            value = extractMarketValue(results, query)
            await recordUsage(env, uid, 'value')
          } catch (valueError) {
            console.error('No se pudo estimar el valor:', valueError)
          }
        }
        const usage = await recordUsage(env, uid, 'analyze')
        return json({ result: { ...analysis, value }, usage }, 200, cors)
      }

      if (url.pathname === '/value') {
        const body = await readJson<ValueBody>(request)
        await assertWithinLimits(env, uid, 'value')
        const result = await estimateValue(env, body)
        const usage = await recordUsage(env, uid, 'value')
        return json({ result, usage }, 200, cors)
      }

      if (url.pathname === '/models') {
        return json({ models: await listModels(env) }, 200, cors)
      }

      return json({ error: 'Ruta no encontrada.' }, 404, cors)
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500
      const message = error instanceof Error ? error.message : 'Error desconocido.'
      console.error('AI worker error:', message)
      return json({ error: message }, status, cors)
    }
  },
}

async function analyze(env: Env, body: AnalyzeBody) {
  const images = normalizeImages(body.images, 3)
  if (images.length === 0) throw new HttpError(400, 'Añade al menos una foto para analizar.')
  const category = String(body.category ?? 'objetos')
  const numismaticaType = body.numismaticaType === 'medalla' ? 'medalla' : 'moneda'
  const guide = category === 'numismatica' ? ANALYZE_FIELDS[numismaticaType] : ANALYZE_FIELDS.generic

  const prompt = [
    'Eres un catalogador experto de bienes patrimoniales y coleccionables.',
    `Categoría del formulario: ${category}.`,
    category === 'numismatica' ? `Tipo seleccionado: ${numismaticaType}.` : '',
    'Analiza las imágenes y devuelve SOLO un JSON válido con la forma {"fields":[{"field":"...","value":"...","confidence":0.0}],"notes":"..."}.',
    'Rellena únicamente campos que puedas justificar con la imagen. No inventes datos, precios, procedencias ni autores.',
    'Si no puedes leer una leyenda o un dato, no lo incluyas. Usa confianza entre 0 y 1.',
    'Para años, usa year_signed (negativo para a.C.) o year_range_text con un rango legible.',
    `Campos permitidos:\n${guide}`,
  ].filter(Boolean).join('\n')

  const data = await callGemini(env, {
    contents: [{
      role: 'user',
      parts: [
        { text: prompt },
        ...images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } })),
      ],
    }],
    generationConfig: {
      temperature: 0.1,
      responseMimeType: 'application/json',
      responseSchema: ANALYZE_SCHEMA,
    },
  })

  const parsed = parseJsonResponse<{ fields?: AiField[]; notes?: string }>(data)
  const fields = (parsed.fields ?? [])
    .filter((field) => field && typeof field.field === 'string' && typeof field.value === 'string')
    .map((field) => ({
      field: field.field.trim(),
      value: field.value.trim(),
      confidence: clamp(Number(field.confidence), 0, 1),
    }))
    .filter((field) => field.field && field.value)

  return { fields, notes: parsed.notes ?? '', model: env.GEMINI_MODEL ?? 'gemini-2.5-flash' }
}

async function estimateValue(env: Env, body: ValueBody) {
  const name = String(body.name ?? '').trim()
  const details = String(body.details ?? '').trim()
  const images = normalizeImages(body.images, 2)
  if (!name && !details && images.length === 0) {
    throw new HttpError(400, 'Añade un nombre, una descripción o una foto para valorar.')
  }

  const query = buildSearchQuery(body)
  const searchResults = await webSearchAll(query, env)
  const sources = searchResults.map((item) => ({ title: item.title, url: item.link }))
  const searchContext = searchResults.length
    ? `Resultados de búsqueda web:\n${searchResults.map((item, index) => (
      `${index + 1}. ${item.title}\n${item.snippet}\n${item.link}`
    )).join('\n\n')}`
    : ''

  const prompt = [
    'Eres un tasador experto en segunda mano, coleccionables, vehículos, embarcaciones y joyería.',
    'Estima un precio de mercado actual en euros para el bien descrito.',
    'Prioriza precios de venta cerrados y comparables reales (eBay vendidos, Todocoleccion, Catawiki, subastas, portales de segunda mano).',
    'Si solo encuentras anuncios activos, indícalo y baja la confianza.',
    'No des una cifra única: devuelve un rango (low/high) y un amount orientativo dentro del rango.',
    'Si no hay datos suficientes, devuelve amount 0, confidence "baja" y explícalo en notes.',
    `Bien: ${name || 'sin nombre'}`,
    details ? `Detalles: ${details}` : '',
    searchContext,
    'Devuelve SOLO un JSON válido con la forma {"amount":0,"currency":"EUR","low":0,"high":0,"sampleSize":0,"confidence":"media","sourceSummary":"...","notes":"...","sources":[{"title":"...","url":"..."}]}.',
  ].filter(Boolean).join('\n')

  // Si tenemos resultados de Google CSE no hace falta activar grounding.
  // Si no, intentamos la búsqueda integrada de Gemini.
  const useGrounding = searchResults.length === 0
  let data: GeminiResponse
  try {
    data = await callGemini(env, {
      contents: [{
        role: 'user',
        parts: [
          { text: prompt },
          ...images.map((image) => ({ inlineData: { mimeType: image.mimeType, data: image.data } })),
        ],
      }],
      tools: useGrounding ? [{ googleSearch: {} }] : undefined,
      generationConfig: {
        temperature: 0.2,
        // El esquema JSON puede no combinarse con grounding en algunos modelos.
        // Con CSE sí lo usamos; con grounding pedimos JSON en el prompt.
        ...(!useGrounding ? {
          responseMimeType: 'application/json',
          responseSchema: VALUE_SCHEMA,
        } : {}),
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message.toLowerCase() : ''
    if (useGrounding && (message.includes('quota') || message.includes('not available'))) {
      throw new HttpError(
        502,
        'La búsqueda web integrada de Gemini no está disponible en tu tier gratuito. Configura SERPAPI_KEY o BRAVE_SEARCH_API_KEY en el Worker para poder valorar con búsqueda web.',
      )
    }
    throw error
  }

  const parsed = parseJsonResponse<{
    amount?: number
    currency?: string
    low?: number
    high?: number
    sampleSize?: number
    confidence?: string
    sourceSummary?: string
    notes?: string
    sources?: Array<{ title?: string; url?: string }>
  }>(data)

  const groundingSources = extractGroundingSources(data)
  const allSources = dedupeSources([
    ...sources,
    ...(parsed.sources ?? []).map((item) => ({ title: String(item.title ?? ''), url: String(item.url ?? '') })),
    ...groundingSources,
  ])

  const amount = Number(parsed.amount) || 0
  const low = Number(parsed.low) || (amount > 0 ? amount : 0)
  const high = Number(parsed.high) || (amount > 0 ? amount : 0)

  return {
    amount,
    currency: String(parsed.currency || 'EUR').toUpperCase(),
    low: Math.min(low, high) || amount,
    high: Math.max(low, high) || amount,
    sampleSize: Math.max(0, Number(parsed.sampleSize) || 0),
    confidence: normalizeConfidence(parsed.confidence),
    sourceSummary: String(parsed.sourceSummary || (allSources.length ? `${allSources.length} fuente(s) web` : 'Sin comparables suficientes')),
    notes: String(parsed.notes ?? ''),
    sources: allSources.slice(0, 8),
    date: new Date().toISOString().slice(0, 10),
    searchQueries: data.candidates?.[0]?.groundingMetadata?.webSearchQueries ?? (query ? [query] : []),
  }
}

async function listModels(env: Env): Promise<Array<{ name: string; displayName?: string; methods?: string[] }>> {
  if (!env.GEMINI_API_KEY) throw new HttpError(500, 'Falta GEMINI_API_KEY en el Worker.')
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
  )
  if (!response.ok) throw new HttpError(502, 'No se pudo listar los modelos de Gemini.')
  const data = await response.json() as {
    models?: Array<{
      name?: string
      displayName?: string
      supportedGenerationMethods?: string[]
    }>
  }
  return (data.models ?? [])
    .map((model) => ({
      name: String(model.name ?? '').replace(/^models\//, ''),
      displayName: model.displayName,
      methods: model.supportedGenerationMethods,
    }))
    .filter((model) => model.name && (model.methods ?? []).includes('generateContent'))
}

async function callGemini(env: Env, payload: Record<string, unknown>): Promise<GeminiResponse> {
  if (!env.GEMINI_API_KEY) throw new HttpError(500, 'Falta GEMINI_API_KEY en el Worker.')
  const model = env.GEMINI_MODEL || 'gemini-2.5-flash'
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    },
  )
  const data = await response.json() as GeminiResponse
  if (!response.ok) {
    const detail = data.error?.message ? `: ${data.error.message}` : ''
    if (/high demand/i.test(detail)) {
      throw new HttpError(503, 'Gemini está saturado o has hecho varias llamadas seguidas. Espera un minuto y vuelve a intentarlo.')
    }
    throw new HttpError(502, `Gemini no pudo completar la petición${detail}`)
  }
  return data
}

function parseJsonResponse<T>(data: GeminiResponse): T {
  const text = data.candidates?.[0]?.content?.parts?.map((part) => part.text ?? '').join('') ?? ''
  if (!text.trim()) throw new HttpError(502, 'Gemini devolvió una respuesta vacía.')
  const cleaned = text.trim().replace(/^```json\s*/i, '').replace(/```$/i, '')
  try {
    return JSON.parse(cleaned) as T
  } catch {
    throw new HttpError(502, 'Gemini devolvió un JSON no válido.')
  }
}

function extractGroundingSources(data: GeminiResponse): Array<{ title: string; url: string }> {
  const chunks = data.candidates?.[0]?.groundingMetadata?.groundingChunks ?? []
  return chunks
    .map((chunk) => ({
      title: String(chunk.web?.title ?? ''),
      url: String(chunk.web?.uri ?? ''),
    }))
    .filter((source) => source.url)
}

interface WebResult {
  title: string
  link: string
  snippet: string
}

async function webSearchAll(query: string, env: Env): Promise<WebResult[]> {
  if (!query) return []
  const providers: Array<() => Promise<WebResult[]>> = []
  if (env.SERPAPI_KEY) providers.push(() => serpApiSearch(query, env))
  if (env.BRAVE_SEARCH_API_KEY) providers.push(() => braveSearch(query, env))
  if (env.GOOGLE_CSE_KEY && env.GOOGLE_CSE_CX) providers.push(() => googleCseSearch(query, env))

  const batches = await Promise.all(providers.map((provider) => provider().catch(() => [])))
  const seen = new Set<string>()
  return batches.flat().filter((result) => {
    if (!result.link || seen.has(result.link)) return false
    seen.add(result.link)
    return true
  })
}

async function braveSearch(query: string, env: Env): Promise<WebResult[]> {
  if (!env.BRAVE_SEARCH_API_KEY) return []
  try {
    const url = new URL('https://api.search.brave.com/res/v1/web/search')
    url.searchParams.set('q', query)
    url.searchParams.set('count', '8')
    url.searchParams.set('country', 'ES')
    url.searchParams.set('search_lang', 'es')
    const response = await fetch(url.toString(), {
      headers: {
        Accept: 'application/json',
        'X-Subscription-Token': env.BRAVE_SEARCH_API_KEY,
      },
    })
    if (!response.ok) return []
    const data = await response.json() as { web?: { results?: Array<{ title?: string; url?: string; description?: string }> } }
    return (data.web?.results ?? []).map((item) => ({
      title: String(item.title ?? ''),
      link: String(item.url ?? ''),
      snippet: String(item.description ?? ''),
    })).filter((item) => item.link)
  } catch {
    return []
  }
}

async function serpApiSearch(query: string, env: Env): Promise<WebResult[]> {
  if (!env.SERPAPI_KEY) return []
  try {
    const url = new URL('https://serpapi.com/search.json')
    url.searchParams.set('engine', 'google')
    url.searchParams.set('q', query)
    url.searchParams.set('hl', 'es')
    url.searchParams.set('gl', 'es')
    url.searchParams.set('num', '10')
    url.searchParams.set('api_key', env.SERPAPI_KEY)
    const response = await fetch(url.toString())
    if (!response.ok) return []
    const data = await response.json() as { organic_results?: Array<{ title?: string; link?: string; snippet?: string }> }
    return (data.organic_results ?? []).map((item) => ({
      title: String(item.title ?? ''),
      link: String(item.link ?? ''),
      snippet: String(item.snippet ?? ''),
    })).filter((item) => item.link)
  } catch {
    return []
  }
}

async function googleCseSearch(query: string, env: Env): Promise<WebResult[]> {
  if (!env.GOOGLE_CSE_KEY || !env.GOOGLE_CSE_CX) return []
  try {
    const response = await fetch(
      `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(env.GOOGLE_CSE_KEY)}&cx=${encodeURIComponent(env.GOOGLE_CSE_CX)}&q=${encodeURIComponent(query)}&hl=es&gl=es&num=8`,
    )
    if (!response.ok) return []
    const data = await response.json() as { items?: Array<{ title?: string; link?: string; snippet?: string }> }
    return (data.items ?? []).map((item) => ({
      title: String(item.title ?? ''),
      link: String(item.link ?? ''),
      snippet: String(item.snippet ?? ''),
    })).filter((item) => item.link)
  } catch {
    return []
  }
}

function buildSearchQuery(body: ValueBody): string {
  const parts = [body.name, body.details].filter((value) => value && String(value).trim())
  if (!parts.length) return ''
  return `${parts.join(' ')} precio segunda mano España valor mercado`
}

function buildSearchQueryFromFields(fields: AiField[], body: AssistBody): string {
  const map = new Map(fields.map((field) => [field.field, field.value]))
  if (body.category === 'numismatica') {
    const parts = [
      map.get('denomination'),
      map.get('ruler'),
      map.get('year_range_text') ?? map.get('year_signed'),
      map.get('material'),
      map.get('mint'),
    ].filter((value): value is string => Boolean(value?.trim()))
    return `${Array.from(new Set(parts)).join(' ')} precio venta subasta España`.trim()
  }

  const brand = map.get('brandOrAuthor')?.trim() ?? ''
  let name = map.get('name')?.trim() ?? ''
  if (brand && name.toLocaleLowerCase('es').includes(brand.toLocaleLowerCase('es'))) {
    name = name.replace(new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i'), '').replace(/\s+/g, ' ').trim()
  }
  const year = map.get('year_signed')?.trim() ?? ''
  const identity = [brand, name, year].filter((value) => value?.trim()).join(' ')
    || body.details?.trim()
    || ''
  return `${identity} segunda mano precio España`.replace(/\s+/g, ' ').trim()
}

const MARKETPLACE_HINTS = [
  'segunda mano', 'usado', 'usada', 'ocasion', 'ocasión', 'pre-owned', 'preowned',
  'vintage', 'subasta', 'auction', 'vendido', 'sold', 'wallapop', 'chrono24',
  'todocoleccion', 'catawiki', 'ebay', 'milanuncios', 'coches.net', 'autoscout24',
  'idealista', 'numista', 'foronum', 'coleccion', 'tasacion', 'tasación',
]

function isMarketplaceResult(result: WebResult): boolean {
  const haystack = `${result.title} ${result.snippet} ${result.link}`.toLocaleLowerCase('es')
  return MARKETPLACE_HINTS.some((hint) => haystack.includes(hint))
}

/**
 * Valoración determinista a partir de los importes que aparecen en los
 * resultados de búsqueda. Evita una segunda llamada a Gemini y usa de verdad
 * las APIs de búsqueda: el modelo solo identifica la pieza.
 */
function extractMarketValue(results: WebResult[], query: string) {
  if (!results.length) return null
  const marketplace = results.filter(isMarketplaceResult)
  const candidateResults = marketplace.length >= 3 ? marketplace : results
  const prices = new Set<number>()
  for (const result of candidateResults) {
    const text = `${result.title} ${result.snippet}`
    for (const match of text.matchAll(/(\d{1,3}(?:[.,]\d{3})*(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s*(?:€|eur(?:os?)?)/gi)) {
      const price = parsePrice(match[1])
      if (price >= 1 && price <= 10_000_000) prices.add(Math.round(price * 100) / 100)
    }
  }
  let values = Array.from(prices).sort((a, b) => a - b)
  if (!values.length) return null

  // Recorta anuncios nuevos o atípicos que se cuelan en la búsqueda de usados.
  const median = percentile(values, 0.5)
  const filtered = values.filter((value) => value >= median / 3 && value <= median * 3)
  if (filtered.length >= 3) values = filtered

  const low = percentile(values, 0.25)
  const high = percentile(values, 0.75)
  const amount = percentile(values, 0.5)
  const sampleSize = values.length
  const confidence = sampleSize >= 5 && high <= low * 2.5
    ? 'alta'
    : sampleSize >= 3
      ? 'media'
      : 'baja'

  return {
    amount,
    currency: 'EUR',
    low: Math.min(low, high),
    high: Math.max(low, high),
    sampleSize,
    confidence,
    sourceSummary: `Precios extraídos de ${candidateResults.length} resultados de búsqueda web`,
    notes: 'Rango orientativo calculado con los importes publicados en los resultados. No es una tasación profesional.',
    sources: dedupeSources(candidateResults.map((result) => ({ title: result.title, url: result.link }))).slice(0, 8),
    date: new Date().toISOString().slice(0, 10),
    searchQueries: [query],
  }
}

function parsePrice(raw: string): number {
  let text = raw.trim()
  const lastComma = text.lastIndexOf(',')
  const lastDot = text.lastIndexOf('.')
  if (lastComma > -1 && lastDot > -1) {
    if (lastComma > lastDot) text = text.replace(/\./g, '').replace(',', '.')
    else text = text.replace(/,/g, '')
  } else if (lastComma > -1) {
    const decimals = text.length - lastComma - 1
    text = decimals === 3 ? text.replace(/,/g, '') : text.replace(',', '.')
  } else if (lastDot > -1) {
    const decimals = text.length - lastDot - 1
    if (decimals === 3) text = text.replace(/\./g, '')
  }
  const parsed = Number(text)
  return Number.isFinite(parsed) ? parsed : 0
}

function percentile(values: number[], fraction: number): number {
  if (values.length === 1) return values[0]
  const position = (values.length - 1) * fraction
  const lower = Math.floor(position)
  const upper = Math.ceil(position)
  if (lower === upper) return values[lower]
  return values[lower] + (values[upper] - values[lower]) * (position - lower)
}

function normalizeImages(images: AiImage[] | undefined, limit: number): AiImage[] {
  return (images ?? [])
    .filter((image) => image && typeof image.data === 'string' && image.data.length > 0)
    .slice(0, limit)
    .map((image) => ({
      mimeType: normalizeMimeType(image.mimeType),
      data: image.data,
    }))
}

function normalizeMimeType(value: string | undefined): string {
  const type = String(value ?? '').toLowerCase()
  if (['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'].includes(type)) return type
  return 'image/webp'
}

function normalizeConfidence(value: unknown): 'alta' | 'media' | 'baja' {
  const text = String(value ?? '').toLowerCase()
  if (text === 'alta' || text === 'high') return 'alta'
  if (text === 'baja' || text === 'low') return 'baja'
  return 'media'
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

function dedupeSources(sources: Array<{ title: string; url: string }>) {
  const seen = new Set<string>()
  return sources.filter((source) => {
    if (!source.url || seen.has(source.url)) return false
    seen.add(source.url)
    return true
  }).map((source) => ({ title: source.title || source.url, url: source.url }))
}

async function verifyFirebaseUser(request: Request, env: Env): Promise<{ uid: string }> {
  const header = request.headers.get('Authorization') ?? ''
  const token = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : ''
  if (!token) throw new HttpError(401, 'Falta la sesión de Firebase.')
  if (!env.FIREBASE_API_KEY) throw new HttpError(500, 'Falta FIREBASE_API_KEY en el Worker.')

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken: token }),
    },
  )
  if (!response.ok) throw new HttpError(401, 'Sesión no válida o caducada.')
  const data = await response.json() as { users?: Array<{ localId?: string }> }
  const uid = data.users?.[0]?.localId
  if (!uid) throw new HttpError(401, 'Sesión no válida.')
  return { uid }
}

async function assertWithinLimits(env: Env, uid: string, kind: UsageKind): Promise<void> {
  if (!env.AI_USAGE) return
  const { dayKey, monthKey, dailyLimit, monthlyLimit } = usageKeys(env, uid, kind)
  const [dailyUsed, monthlyUsed] = await Promise.all([
    env.AI_USAGE.get(dayKey),
    env.AI_USAGE.get(monthKey),
  ])
  if (Number(dailyUsed ?? 0) >= dailyLimit) {
    throw new HttpError(429, `Límite diario de IA alcanzado (${dailyLimit}). Inténtalo mañana.`)
  }
  if (Number(monthlyUsed ?? 0) >= monthlyLimit) {
    throw new HttpError(429, `Límite mensual de IA alcanzado (${monthlyLimit}).`)
  }
}

async function recordUsage(env: Env, uid: string, kind: UsageKind) {
  if (!env.AI_USAGE) return { metering: false, used: 0, limit: 0, remaining: 0 }
  const { dayKey, monthKey, dailyLimit } = usageKeys(env, uid, kind)
  const [dailyUsed, monthlyUsed] = await Promise.all([
    env.AI_USAGE.get(dayKey),
    env.AI_USAGE.get(monthKey),
  ])
  const nextDaily = Number(dailyUsed ?? 0) + 1
  const nextMonthly = Number(monthlyUsed ?? 0) + 1
  await Promise.all([
    env.AI_USAGE.put(dayKey, String(nextDaily), { expirationTtl: 60 * 60 * 24 * 40 }),
    env.AI_USAGE.put(monthKey, String(nextMonthly), { expirationTtl: 60 * 60 * 24 * 70 }),
  ])
  return { metering: true, used: nextDaily, limit: dailyLimit, remaining: Math.max(0, dailyLimit - nextDaily) }
}

function usageKeys(env: Env, uid: string, kind: UsageKind) {
  const today = new Date().toISOString().slice(0, 10)
  const month = today.slice(0, 7)
  const dailyLimit = Number(kind === 'analyze' ? env.DAILY_ANALYZE_LIMIT ?? 30 : env.DAILY_VALUE_LIMIT ?? 10)
  const monthlyLimit = Number(env.MONTHLY_LIMIT ?? 200)
  return {
    dayKey: `usage:${kind}:${uid}:${today}`,
    monthKey: `usage:month:${uid}:${month}`,
    dailyLimit: Number.isFinite(dailyLimit) && dailyLimit > 0 ? dailyLimit : 30,
    monthlyLimit: Number.isFinite(monthlyLimit) && monthlyLimit > 0 ? monthlyLimit : 200,
  }
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const allowed = (env.ALLOWED_ORIGINS ?? DEFAULT_ALLOWED_ORIGINS.join(','))
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean)
  const origin = request.headers.get('Origin') ?? ''
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0] ?? DEFAULT_ALLOWED_ORIGINS[0]
  return {
    'Access-Control-Allow-Origin': allowOrigin,
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8' },
  })
}

async function readJson<T>(request: Request): Promise<T> {
  try {
    return await request.json() as T
  } catch {
    throw new HttpError(400, 'El cuerpo de la petición no es JSON válido.')
  }
}
