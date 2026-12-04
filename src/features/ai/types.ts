export interface AiImageInput {
  mimeType: string
  data: string
}

export interface AiSource {
  title: string
  url: string
}

export interface AiFieldSuggestion {
  field: string
  value: string
  confidence: number
}

export interface AiAnalyzeResult {
  fields: AiFieldSuggestion[]
  notes?: string
  model?: string
}

export interface AiAssistResult extends AiAnalyzeResult {
  value?: AiMarketValue | null
}

export interface AiAssistResponse {
  result: AiAssistResult
  usage: AiUsage
}

export interface AiMarketValue {
  amount: number
  currency: string
  low: number
  high: number
  sampleSize: number
  confidence: 'alta' | 'media' | 'baja'
  sourceSummary: string
  notes?: string
  sources: AiSource[]
  date: string
  searchQueries?: string[]
}

export interface AiUsage {
  metering: boolean
  used: number
  limit: number
  remaining: number
}

export interface AiAnalyzeResponse {
  result: AiAnalyzeResult
  usage: AiUsage
}

export interface AiValueResponse {
  result: AiMarketValue
  usage: AiUsage
}
