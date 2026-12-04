import { auth } from '@/lib/firebase'
import { getPrivateStorageBlob, isStoragePath } from '@/lib/storageFiles'
import type {
  AiAnalyzeResponse,
  AiImageInput,
  AiValueResponse,
} from './types'

const OFFICIAL_ORIGIN = 'https://axgaldo.github.io'
const OFFICIAL_WORKER_URL = 'https://legacy-manager-ai.axgaldo.workers.dev'

function resolveAiWorkerUrl(): string {
  const configured = (import.meta.env.VITE_AI_WORKER_URL ?? '').trim()
  if (configured) return configured.replace(/\/+$/, '')
  // La build oficial funciona sin depender de un secreto de GitHub. Otras
  // instalaciones deben definir VITE_AI_WORKER_URL.
  if (typeof window !== 'undefined' && window.location.origin === OFFICIAL_ORIGIN) {
    return OFFICIAL_WORKER_URL
  }
  return ''
}

const AI_WORKER_URL = resolveAiWorkerUrl()

export function isAiEnabled(): boolean {
  return Boolean(AI_WORKER_URL)
}

export async function analyzeAsset(input: {
  category: string
  numismaticaType: 'moneda' | 'medalla'
  photos: string[]
}): Promise<AiAnalyzeResponse> {
  return post<AiAnalyzeResponse>('/analyze', {
    category: input.category,
    numismaticaType: input.numismaticaType,
    images: await photosToAiImages(input.photos, 3),
  })
}

export async function estimateAssetValue(input: {
  category: string
  name: string
  details: string
  photos: string[]
}): Promise<AiValueResponse> {
  return post<AiValueResponse>('/value', {
    category: input.category,
    name: input.name,
    details: input.details,
    images: await photosToAiImages(input.photos, 2),
  })
}

/** Convierte fotos locales (data URL) o de Storage en el JSON que espera el Worker. */
export async function photosToAiImages(photos: string[], limit: number): Promise<AiImageInput[]> {
  const selected = photos.filter(Boolean).slice(0, limit)
  const result: AiImageInput[] = []
  for (const photo of selected) {
    try {
      const blob = photo.startsWith('data:')
        ? await (await fetch(photo)).blob()
        : isStoragePath(photo)
          ? await getPrivateStorageBlob(photo)
          : null
      if (!blob) continue
      result.push(await resizeForAi(blob))
    } catch (error) {
      console.error('No se pudo preparar una foto para la IA:', error)
    }
  }
  return result
}

/**
 * Reduce la imagen antes de enviarla: menos píxeles = menos tokens, menos
 * latencia y menos probabilidad de tocar los límites del tier gratuito.
 */
async function resizeForAi(blob: Blob, maxSize = 1024): Promise<AiImageInput> {
  const bitmap = await createImageBitmap(blob)
  const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(bitmap.width * scale))
  canvas.height = Math.max(1, Math.round(bitmap.height * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('No se pudo preparar la imagen.')
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const dataUrl = canvas.toDataURL('image/jpeg', 0.78)
  return {
    mimeType: 'image/jpeg',
    data: dataUrl.slice(dataUrl.indexOf(',') + 1),
  }
}

async function post<T>(path: string, body: unknown): Promise<T> {
  if (!AI_WORKER_URL) throw new Error('La IA no está configurada en esta build.')
  const user = auth.currentUser
  if (!user) throw new Error('Inicia sesión para usar la IA.')
  const token = await user.getIdToken()
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 90_000)
  try {
    const response = await fetch(`${AI_WORKER_URL}${path}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    })
    const data = await response.json().catch(() => ({})) as { error?: string }
    if (!response.ok) throw new Error(data.error || `La IA respondió con error ${response.status}.`)
    return data as T
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('La IA tardó demasiado en responder. Inténtalo de nuevo.')
    }
    throw error
  } finally {
    window.clearTimeout(timer)
  }
}


