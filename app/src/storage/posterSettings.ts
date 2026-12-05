// src/storage/posterSettings.ts
// Export settings stored with a QR poster, so it can be opened again as a
// template. Shared by the export dialog and the server, which checks them.

export const PAPERS = ['A4', 'A3', 'A2', 'A1', 'P40x50'] as const
export type Paper = (typeof PAPERS)[number]
export type Orientation = 'portrait' | 'landscape'
export type Content = 'line' | 'relation' | 'all'
export type SheetStyle = 'tree' | 'directory'
export type Detail = 'years' | 'dates' | 'all'
export type HeadingTexts = { kicker?: string; title?: string; subtitle?: string }

export type PosterSettings = {
  content: Content
  style: SheetStyle
  detail: Detail
  withTree: boolean
  /** null: chosen automatically */
  paper: Paper | null
  orientation: Orientation | null
  /** Texts the user wrote; missing ones follow the content */
  texts: HeadingTexts
  /** Person whose line was exported, for content "line" */
  linePerson: string | null
  /** The two people of an exported relation */
  pair: { from: string; to: string } | null
}

const MAX_TEXT = 500
const MAX_ID = 100

const oneOf = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(value as T) ? (value as T) : undefined
const id = (value: unknown) => (typeof value === 'string' && value.length > 0 && value.length <= MAX_ID ? value : null)

/** Checked settings, or null if they are not settings at all */
export function parsePosterSettings(raw: unknown): PosterSettings | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const r = raw as Record<string, unknown>
  const content = oneOf(r.content, ['line', 'relation', 'all'] as const)
  const style = oneOf(r.style, ['tree', 'directory'] as const)
  const detail = oneOf(r.detail, ['years', 'dates', 'all'] as const)
  if (!content || !style || !detail || typeof r.withTree !== 'boolean') return null
  const texts: HeadingTexts = {}
  if (r.texts && typeof r.texts === 'object') {
    for (const key of ['kicker', 'title', 'subtitle'] as const) {
      const v = (r.texts as Record<string, unknown>)[key]
      if (typeof v === 'string') texts[key] = v.slice(0, MAX_TEXT)
    }
  }
  const pair = r.pair as { from?: unknown; to?: unknown } | null | undefined
  const from = id(pair?.from)
  const to = id(pair?.to)
  return {
    content,
    style,
    detail,
    withTree: r.withTree,
    paper: oneOf(r.paper, PAPERS) ?? null,
    orientation: oneOf(r.orientation, ['portrait', 'landscape'] as const) ?? null,
    texts,
    linePerson: id(r.linePerson),
    pair: from && to ? { from, to } : null,
  }
}
