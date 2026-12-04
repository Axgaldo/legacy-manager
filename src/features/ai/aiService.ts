import { auth } from '@/lib/firebase'
import { getPrivateStorageBlob, isStoragePath } from '@/lib/storageFiles'
import type {
  AiAnalyzeResponse,
  AiImageInput,
  AiValueResponse,
} from './types'

const AI_WORKER_URL = (import.meta.env.VITE_AI_WORKER_URL ?? '').trim().replace(/\/+$/, '')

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
    if (photo.startsWith('data:')) {
      const [header, data] = photo.split(',', 2)
      const mimeType = header.match(/^data:([^;]+)/)?.[1] ?? 'image/webp'
      if (data) result.push({ mimeType, data })
      continue
    }
    if (!isStoragePath(photo)) continue
    try {
      const blob = await getPrivateStorageBlob(photo)
      result.push({
        mimeType: blob.type || 'image/webp',
        data: await blobToBase64(blob),
      })
    } catch (error) {
      console.error('No se pudo leer una foto para la IA:', error)
    }
  }
  return result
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

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => {
      const result = String(reader.result ?? '')
      resolve(result.includes(',') ? result.slice(result.indexOf(',') + 1) : result)
    }
    reader.onerror = () => reject(new Error('No se pudo convertir la imagen.'))
    reader.readAsDataURL(blob)
  })
}
