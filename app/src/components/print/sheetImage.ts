// src/components/print/sheetImage.ts
//
// The print sheet as a JPG for photo services that do not take PDFs (photo
// kiosks, drugstore poster prints). The sheet is drawn again at print
// resolution, so text and the tree stay sharp: up to 300 dpi, at most about
// 16 megapixels, the largest canvas Safari on iPhone and iPad can draw. That is
// about 230 dpi on a 40 × 50 cm poster, well above what photo services ask for.

import { domToCanvas } from 'modern-screenshot'
import type { PosterSettings } from '@/storage/posterSettings'

const TARGET_DPI = 300
const MAX_PIXELS = 16_000_000
const QUALITY = 0.95

export type SheetImage = { blob: Blob; width: number; height: number; dpi: number }

export async function renderSheetImage(sheet: HTMLElement, widthMm: number): Promise<SheetImage> {
  await document.fonts?.ready
  const w = sheet.offsetWidth
  const h = sheet.offsetHeight
  let scale = Math.min(TARGET_DPI / 96, Math.sqrt(MAX_PIXELS / (w * h)))
  let lastError: unknown = null
  // If the device cannot draw that large, try a little smaller
  for (let attempt = 0; attempt < 3; attempt++, scale *= 0.75) {
    try {
      const canvas = await domToCanvas(sheet, {
        scale,
        width: w,
        height: h,
        backgroundColor: '#ffffff',
        // Only the sheet: no preview shadow
        style: { boxShadow: 'none', margin: '0' },
        fetch: { requestInit: { credentials: 'same-origin' } },
      })
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', QUALITY))
      if (!blob || blob.size < 1000) throw new Error('empty image')
      const dpi = Math.round(canvas.width / (widthMm / 25.4))
      return { blob: await withDpi(blob, dpi), width: canvas.width, height: canvas.height, dpi }
    } catch (e) {
      lastError = e
    }
  }
  throw lastError instanceof Error ? lastError : new Error('image failed')
}

/** Writes the resolution into the JFIF header, so programs show the right print size */
async function withDpi(blob: Blob, dpi: number): Promise<Blob> {
  const bytes = new Uint8Array(await blob.arrayBuffer())
  const jfif = bytes[2] === 0xff && bytes[3] === 0xe0 && String.fromCharCode(...bytes.slice(6, 11)) === 'JFIF\0'
  if (!jfif) return blob
  bytes[13] = 1 // dots per inch
  bytes[14] = dpi >> 8
  bytes[15] = dpi & 0xff
  bytes[16] = dpi >> 8
  bytes[17] = dpi & 0xff
  return new Blob([bytes], { type: 'image/jpeg' })
}

/** A file name with letters, digits, spaces and . _ - only */
export function imageFileName(title: string, paperLabel: string): string {
  const clean = (s: string) =>
    s
      .replace(/×/g, 'x')
      .replace(/[^\p{L}\p{N} ._-]+/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  return `${clean(title) || 'Stammbaum'} ${clean(paperLabel)}.jpg`
}

export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

/** A new token for a poster's QR code: 128 random bits, URL-safe, 22 characters */
export function newPosterToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
}

/** A small preview for the gallery of QR posters */
export async function thumbnail(blob: Blob, width = 480): Promise<Blob> {
  const bitmap = await createImageBitmap(blob)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = Math.round((bitmap.height / bitmap.width) * width)
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  bitmap.close()
  const out = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.85))
  if (!out) throw new Error('no preview')
  return out
}

/** Stores a QR poster (image, preview, settings); throws if that fails */
export async function uploadQrPoster(
  treeId: string,
  meta: { token: string; title: string; settings: PosterSettings; width: number; height: number },
  image: Blob,
  thumb: Blob,
): Promise<void> {
  const form = new FormData()
  form.append('token', meta.token)
  form.append('title', meta.title)
  form.append('settings', JSON.stringify(meta.settings))
  form.append('width', String(meta.width))
  form.append('height', String(meta.height))
  form.append('image', image, 'poster.jpg')
  form.append('thumb', thumb, 'poster.thumb.jpg')
  const res = await fetch(`/api/trees/${encodeURIComponent(treeId)}/posters`, { method: 'POST', body: form })
  if (!res.ok) throw new Error(`poster upload: ${res.status}`)
}
