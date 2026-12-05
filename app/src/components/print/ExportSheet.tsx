// src/components/print/ExportSheet.tsx
//
// PDF export: a line, a relation or the whole family on one sheet, A4 to A1
// or a 40 × 50 cm poster, portrait or landscape. Two styles: the tree itself,
// or a wall poster with the oldest generations as a small tree and everyone
// listed below with all details. The heading (kicker, title, subtitle) can be
// rewritten freely. Printing or saving as PDF goes through the browser's print
// dialog, which keeps everything crisp (vectors, real fonts).

import { useEffect, useMemo, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { ArrowLeft, Download, ImageDown, Printer, QrCode as QrIcon, RotateCcw, Share2 } from 'lucide-react'
import { lineageOf, lineageView, lineDepth, subTree, type Tree } from '@/family/model'
import { CARD_SLOT, topGenerations } from '@/family/directory'
import { findConnection } from '@/family/kinship'
import { describeLineScope, splitName } from '@/family/format'
import type { TreeLayout } from '@/family/layout/types'
import { useFamily } from '@/components/app/FamilyProvider'
import { useView } from '@/components/app/ViewProvider'
import { useTreeLayout } from '@/components/tree/useTreeLayout'
import { describeRelation } from '@/components/relation/RelationCard'
import { Segmented, Toggle } from '@/components/ui/Choice'
import { Button } from '@/components/ui/Button'
import { Flourish } from '@/components/ui/Flourish'
import { INTL_TAG } from '@/i18n/locales'
import { useI18n } from '@/i18n/I18nProvider'
import { TreeDrawing } from './TreeDrawing'
import { DirectoryBody, type Detail } from './DirectoryBody'
import { Rings } from './Rings'
import { QrCode } from './QrCode'
import {
  downloadBlob,
  imageFileName,
  newPosterToken,
  renderSheetImage,
  thumbnail,
  uploadQrPoster,
  type SheetImage,
} from './sheetImage'
import { parsePosterSettings, type PosterSettings } from '@/storage/posterSettings'

type Content = 'line' | 'relation' | 'all'
type Style = 'tree' | 'directory'
type Orientation = 'portrait' | 'landscape'
type Paper = 'A4' | 'A3' | 'A2' | 'A1' | 'P40x50'

/** Paper sizes in mm, portrait (width, height) */
const PAPER: Record<Paper, [number, number]> = {
  A4: [210, 297],
  A3: [297, 420],
  A2: [420, 594],
  A1: [594, 841],
  P40x50: [400, 500],
}
const PAPERS = Object.keys(PAPER) as Paper[]
/** Papers the automatic choice picks from (the poster only when chosen) */
const ISO_PAPERS: Paper[] = ['A4', 'A3', 'A2', 'A1']
const PAPER_LABEL: Record<Paper, string> = { A4: 'A4', A3: 'A3', A2: 'A2', A1: 'A1', P40x50: '40×50 cm' }
const PX_PER_MM = 96 / 25.4
/** Font size of given names on the cards (px at scale 1) */
const NAME_PX = 16.5
/** From this size on the print counts as easy to read */
const READABLE_PT = 6.5
/** From this size on the directory counts as easy to read, also for older eyes */
const READABLE_TEXT_PT = 11
const PT_PER_MM = 72 / 25.4
const EMPTY_TREE: Tree = { version: 3, rootId: '', members: {} }

/** Sheet dimensions in mm; everything scales with the paper. The header grows
 * with the number of subtitle lines so they never run into the tree. */
function sheetGeometry(paper: Paper, orientation: Orientation, lines = 1, qr = false) {
  const [short, long] = PAPER[paper]
  const [w, h] = orientation === 'portrait' ? [short, long] : [long, short]
  const k = short / 210
  const margin = 9 * k
  const pad = 5 * k
  const header = (21 + 4.2 * lines) * k
  // A QR code needs room to scan from arm's length: about 2 cm on the poster
  const qrSize = Math.max(18, 13 * k)
  const footer = qr ? qrSize + 1.5 * k : 6 * k
  return {
    w,
    h,
    k,
    margin,
    pad,
    header,
    footer,
    qrSize,
    treeW: w - 2 * (margin + pad),
    treeH: h - 2 * (margin + pad) - header - footer,
  }
}

/** Scale at which the tree fits the sheet (tree pixels → CSS pixels) */
function treeScale(layout: TreeLayout, paper: Paper, orientation: Orientation, lines = 1) {
  const g = sheetGeometry(paper, orientation, lines)
  return Math.min((g.treeW * PX_PER_MM) / layout.width, (g.treeH * PX_PER_MM) / layout.height, 1.25 * g.k)
}

const namePt = (scale: number) => NAME_PX * scale * 0.75

function bestOrientation(layout: TreeLayout, paper: Paper, lines = 1): Orientation {
  return treeScale(layout, paper, 'landscape', lines) >= treeScale(layout, paper, 'portrait', lines)
    ? 'landscape'
    : 'portrait'
}

/** Smallest paper on which names are easy to read (otherwise the largest) */
function bestPaper(layout: TreeLayout, lines = 1): Paper {
  return (
    ISO_PAPERS.find((p) => namePt(treeScale(layout, p, bestOrientation(layout, p, lines), lines)) >= READABLE_PT) ??
    'A1'
  )
}

/** Font size of the title in em: smaller for long titles so they stay on one line */
function titleEm(title: string, widthMm: number, baseMm: number) {
  const fits = (widthMm * 0.92) / (Math.max(title.length, 1) * 0.5 * baseMm)
  return Math.max(1.1, Math.min(2.15, fits))
}

export function ExportSheet() {
  const { exportOpen, setExportOpen } = useView()
  const { treeId } = useFamily()
  const [preset, setPreset] = useState<PosterSettings | null>(null)
  // A template that arrives while the dialog is open starts it afresh with its settings
  const [presetRound, setPresetRound] = useState(0)

  // ?poster=<token>: a QR poster opened from the admin gallery as a template
  useEffect(() => {
    const url = new URL(window.location.href)
    const token = url.searchParams.get('poster')
    if (!token) return
    url.searchParams.delete('poster')
    window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash)
    void fetch(`/api/trees/${treeId}/posters?token=${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then((res) => (res.ok ? (res.json() as Promise<{ settings?: unknown }>) : null))
      .then((data) => {
        const settings = parsePosterSettings(data?.settings)
        if (!settings) return
        setPreset(settings)
        setPresetRound((n) => n + 1)
        setExportOpen(true)
      })
      .catch(() => {})
  }, [treeId, setExportOpen])

  return exportOpen ? <ExportDialog key={presetRound} preset={preset} onClose={() => setPreset(null)} /> : null
}

function ExportDialog({ preset, onClose }: { preset: PosterSettings | null; onClose: () => void }) {
  const { tree, index, familyName, treeId, canMakePosters } = useFamily()
  const { setExportOpen, lineId, meId, relation, lineScope } = useView()
  const { t, locale } = useI18n()
  const close = () => {
    onClose()
    setExportOpen(false)
  }

  // A template brings its own people, if they are still in the tree
  const known = (id: string | null | undefined) => (id && index.byId.has(id) ? id : null)
  const linePerson = known(preset?.linePerson) ?? lineId ?? meId
  const presetPair = preset?.pair && known(preset.pair.from) && known(preset.pair.to) ? preset.pair : null
  const pairFrom = presetPair?.from ?? relation?.from ?? null
  const pairTo = presetPair?.to ?? relation?.to ?? null
  const pair = useMemo(() => (pairFrom && pairTo ? { from: pairFrom, to: pairTo } : null), [pairFrom, pairTo])
  const [content, setContent] = useState<Content>(() => {
    const wanted = preset?.content
    if (wanted === 'all' || (wanted === 'line' && linePerson) || (wanted === 'relation' && pair)) return wanted
    return pair ? 'relation' : linePerson ? 'line' : 'all'
  })
  const [orientationChoice, setOrientationChoice] = useState<Orientation | null>(preset?.orientation ?? null)
  const [paperChoice, setPaperChoice] = useState<Paper | null>(preset?.paper ?? null)
  const [style, setStyle] = useState<Style>(preset?.style ?? 'tree')
  const [detail, setDetail] = useState<Detail>(preset?.detail ?? 'dates')
  const [withTree, setWithTree] = useState(preset?.withTree ?? true)
  // QR poster (lib/posters.ts): the image is stored and the code on it leads there, to
  // this image only. The code stays on the sheet only as long as it is the saved one.
  const [qrPending, setQrPending] = useState<string | null>(null)
  const [qrPoster, setQrPoster] = useState<{ token: string; key: string } | null>(null)
  /** Directory font in mm; null: does not fit; undefined: not measured yet */
  const [textMm, setTextMm] = useState<number | null | undefined>(undefined)
  // JPG for photo services
  const sheetRef = useRef<HTMLElement>(null)
  const [imaging, setImaging] = useState<'image' | 'poster' | null>(null)
  const [image, setImage] = useState<(SheetImage & { name: string }) | null>(null)
  const [imageFailed, setImageFailed] = useState<'image' | 'poster' | null>(null)

  // What gets printed: the excerpt, highlighted people, the person at the centre
  const view = useMemo(() => {
    if (content === 'line' && linePerson) {
      return {
        tree: subTree(tree, lineageView(index, linePerson, lineScope)),
        focus: linePerson,
        highlight: lineageOf(index, linePerson),
      }
    }
    if (content === 'relation' && pair) {
      const c = findConnection(index, pair.from, pair.to)
      const ids = new Set(c ? [...c.path, ...c.common] : [pair.from, pair.to])
      return { tree: subTree(tree, ids), focus: pair.from, highlight: ids }
    }
    return { tree, focus: null, highlight: null }
  }, [content, tree, index, linePerson, lineScope, pair])
  const { layout } = useTreeLayout(view.tree, view.focus)
  const auto = useHeading(content, view.tree, layout, linePerson, pair, familyName)

  // Own texts for the heading; a field not touched follows the content
  const [custom, setCustom] = useState<Partial<Record<HeadingField, string>>>(preset?.texts ?? {})
  const setField = (field: HeadingField, value: string) => setCustom((c) => ({ ...c, [field]: value }))
  const customized = Object.keys(custom).length > 0
  const subtitle = custom.subtitle ?? auto.lines.join('\n')
  const heading: Heading = {
    ...auto,
    kicker: (custom.kicker ?? auto.kicker).trim(),
    title: (custom.title ?? auto.title).trim(),
    lines: subtitle
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
  }
  const lines = heading.lines.length

  // The poster is made for 40 × 50 cm, portrait
  const directory = style === 'directory'
  const paper = paperChoice ?? (directory ? 'P40x50' : layout ? bestPaper(layout, lines) : 'A4')
  const orientation =
    orientationChoice ?? (directory ? 'portrait' : layout ? bestOrientation(layout, paper, lines) : 'landscape')
  // What a QR poster stores to be opened again as a template
  const settings: PosterSettings = {
    content,
    style,
    detail,
    withTree,
    paper,
    orientation,
    texts: custom,
    linePerson: content === 'line' ? linePerson : null,
    pair: content === 'relation' ? pair : null,
  }
  const baseKey = JSON.stringify([settings, heading])
  const qrToken = qrPending ?? (qrPoster?.key === baseKey ? qrPoster.token : null)
  const posterUrl = qrToken && typeof window !== 'undefined' ? `${window.location.origin}/p/${qrToken}` : null
  const geo = sheetGeometry(paper, orientation, lines, !!qrToken)
  const scale = layout ? treeScale(layout, paper, orientation, lines) : 1
  const pt = namePt(scale)

  // Poster: the oldest generations that fit side by side with readable names
  const perRow = Math.max(2, Math.floor((geo.treeW * PX_PER_MM) / (CARD_SLOT * 0.42 * geo.k)))
  const overviewTree = useMemo(
    () => (directory && withTree && layout ? subTree(view.tree, topGenerations(layout, perRow)) : EMPTY_TREE),
    [directory, withTree, layout, view.tree, perRow],
  )
  const { layout: overview } = useTreeLayout(overviewTree)
  const textPt = textMm ? textMm * PT_PER_MM : 0

  // A finished image belongs to the sheet as it was; any change makes it stale
  const sheetKey = JSON.stringify([baseKey, qrToken])
  const [imageKey, setImageKey] = useState('')
  const currentImage = image && imageKey === sheetKey ? image : null
  const fileName = imageFileName(heading.title || familyName, PAPER_LABEL[paper])

  const saveImage = async () => {
    const el = sheetRef.current
    if (!el) return
    setImaging('image')
    setImageFailed(null)
    try {
      const result = await renderSheetImage(el, geo.w)
      setImage({ ...result, name: fileName })
      setImageKey(sheetKey)
      downloadBlob(result.blob, fileName)
    } catch {
      setImageFailed('image')
    } finally {
      setImaging(null)
    }
  }

  /** Puts a new QR code on the sheet, draws it and stores image and settings */
  const createQrPoster = async () => {
    const el = sheetRef.current
    if (!el) return
    const token = newPosterToken()
    setImaging('poster')
    setImageFailed(null)
    // The code needs room at the bottom: let the directory fit itself again first
    flushSync(() => setQrPending(token))
    await nextFrame()
    await nextFrame()
    try {
      const result = await renderSheetImage(el, geo.w)
      const preview = await thumbnail(result.blob)
      const title = heading.title || familyName
      await uploadQrPoster(treeId, { token, title, settings, ...result }, result.blob, preview)
      setQrPoster({ token, key: baseKey })
      setImage({ ...result, name: fileName })
      setImageKey(JSON.stringify([baseKey, token]))
      downloadBlob(result.blob, fileName)
    } catch {
      setImageFailed('poster')
    } finally {
      setQrPending(null)
      setImaging(null)
    }
  }
  const imageFile = currentImage ? new File([currentImage.blob], currentImage.name, { type: 'image/jpeg' }) : null
  const canShare = !!imageFile && typeof navigator !== 'undefined' && !!navigator.canShare?.({ files: [imageFile] })
  const shareImage = () => {
    if (imageFile) void navigator.share({ files: [imageFile] }).catch(() => {})
  }

  // Print in the chosen design, but always light: paper is white
  useEffect(() => {
    const root = document.documentElement
    const prev = root.dataset.mode
    root.dataset.mode = 'light'
    return () => {
      if (prev) root.dataset.mode = prev
    }
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setExportOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [setExportOpen])

  const options: Array<{ value: Content; label: string }> = []
  if (linePerson) {
    const p = index.byId.get(linePerson)
    const label = linePerson === meId ? t.print.myLine : t.print.lineOf(p ? splitName(p.name).given || p.name : '…')
    options.push({ value: 'line', label })
  }
  if (pair) options.push({ value: 'relation', label: t.print.relation })
  options.push({ value: 'all', label: t.print.wholeFamily })

  const chooseContent = (c: Content) => {
    setContent(c)
    setPaperChoice(null)
    setOrientationChoice(null)
  }
  const chooseStyle = (s: Style) => {
    setStyle(s)
    setPaperChoice(null)
    setOrientationChoice(null)
  }

  return (
    <div className="page-backdrop fixed inset-0 z-[80] flex flex-col overflow-hidden bg-canvas print:static print:block print:overflow-visible print:bg-none">
      <style>{`@page { size: ${geo.w}mm ${geo.h}mm; margin: 0 }`}</style>

      {/* The safe area pads the bar, so the row keeps its height under a phone's notch */}
      <header className="header-bar shrink-0 pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] pt-[env(safe-area-inset-top)] text-on-primary print:hidden">
        <div className="flex h-14 items-center gap-2 px-3">
          <button
            type="button"
            onClick={close}
            className="flex h-10 shrink-0 items-center gap-1.5 rounded-full px-3 text-[15px] text-on-primary/90 hover:bg-on-primary/10"
          >
            <ArrowLeft className="h-4 w-4" /> {t.print.back}
          </button>
          <h1 className="min-w-0 truncate font-display text-[1.35rem] text-on-primary-accent">{t.print.title}</h1>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 flex-col overflow-auto pb-[env(safe-area-inset-bottom)] md:flex-row md:overflow-hidden print:block print:overflow-visible print:pb-0">
        {/* Settings */}
        <aside className="shrink-0 p-3 md:w-[380px] md:overflow-auto md:p-4 print:hidden">
          <div className="surface flex flex-col gap-4 rounded-card border border-frame/60 p-4 shadow-card">
            <Segmented dense label={t.print.content} value={content} options={options} onChange={chooseContent} />
            <Segmented
              label={t.print.style}
              value={style}
              options={[
                { value: 'tree', label: t.print.styleTree },
                { value: 'directory', label: t.print.styleDirectory },
              ]}
              onChange={chooseStyle}
            />
            {directory && (
              <>
                <Segmented
                  dense
                  label={t.print.details}
                  value={detail}
                  options={[
                    { value: 'years', label: t.print.detailsYears },
                    { value: 'dates', label: t.print.detailsDates },
                    { value: 'all', label: t.print.detailsAll },
                  ]}
                  onChange={setDetail}
                />
                <Toggle checked={withTree} onChange={setWithTree}>
                  {t.print.showTree}
                </Toggle>
              </>
            )}
            <div className="flex flex-col gap-3">
              <div>
                <label htmlFor="export-title" className="field-label">
                  {t.print.headingTitle}
                </label>
                <input
                  id="export-title"
                  className="field"
                  value={custom.title ?? auto.title}
                  onChange={(e) => setField('title', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="export-kicker" className="field-label">
                  {t.print.headingKicker}
                </label>
                <input
                  id="export-kicker"
                  className="field"
                  value={custom.kicker ?? auto.kicker}
                  onChange={(e) => setField('kicker', e.target.value)}
                />
              </div>
              <div>
                <label htmlFor="export-subtitle" className="field-label">
                  {t.print.headingSubtitle}
                </label>
                <textarea
                  id="export-subtitle"
                  className="field resize-y"
                  rows={2}
                  value={subtitle}
                  onChange={(e) => setField('subtitle', e.target.value)}
                />
              </div>
              <p className="text-sm leading-snug text-ink-faint">{t.print.headingHint}</p>
              {customized && (
                <button
                  type="button"
                  onClick={() => setCustom({})}
                  className="flex items-center gap-1.5 self-start text-sm text-accent hover:underline"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> {t.print.headingReset}
                </button>
              )}
            </div>
            <Segmented
              label={t.print.format}
              value={orientation}
              options={[
                { value: 'portrait', label: t.print.portrait },
                { value: 'landscape', label: t.print.landscape },
              ]}
              onChange={setOrientationChoice}
            />
            <Segmented
              dense
              label={t.print.paper}
              value={paper}
              options={PAPERS.map((p) => ({ value: p, label: PAPER_LABEL[p] }))}
              onChange={setPaperChoice}
            />
            {paper === 'P40x50' && <p className="-mt-2 text-sm leading-snug text-ink-muted">{t.print.posterHint}</p>}
            <p className="text-sm leading-snug text-ink-muted" aria-live="polite">
              {!layout || (directory && textMm === undefined)
                ? t.print.layingOut
                : directory
                  ? textMm === null
                    ? t.print.tooMuch
                    : t.print.textPt(textPt.toLocaleString(INTL_TAG[locale], { maximumFractionDigits: 1 })) +
                      (textPt < READABLE_TEXT_PT ? t.print.textSmaller : t.print.readable)
                  : t.print.namePt(pt.toLocaleString(INTL_TAG[locale], { maximumFractionDigits: 1 })) +
                    (pt < READABLE_PT ? t.print.choosebigger : t.print.readable)}
            </p>
            <div>
              <Button
                variant="primary"
                className="w-full"
                icon={<Printer className="h-4 w-4" />}
                onClick={() => window.print()}
                disabled={!layout || !!imaging || (directory && !textMm)}
              >
                {t.print.print}
              </Button>
              <p className="mt-2 text-sm leading-snug text-ink-faint">{t.print.printHint}</p>
            </div>
            <div>
              <Button
                className="w-full"
                icon={<ImageDown className="h-4 w-4" />}
                onClick={saveImage}
                loading={imaging === 'image'}
                disabled={!layout || !!imaging || (directory && !textMm)}
              >
                {imaging === 'image' ? t.print.imaging : t.print.saveImage}
              </Button>
              <p className="mt-2 text-sm leading-snug text-ink-faint" aria-live="polite">
                {imageFailed === 'image'
                  ? t.print.imageFailed
                  : currentImage
                    ? t.print.imageReady(
                        currentImage.width.toLocaleString(INTL_TAG[locale]),
                        currentImage.height.toLocaleString(INTL_TAG[locale]),
                        String(currentImage.dpi),
                      )
                    : t.print.imageHint}
              </p>
              {currentImage && (
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    icon={<Download className="h-4 w-4" />}
                    onClick={() => downloadBlob(currentImage.blob, currentImage.name)}
                  >
                    {t.print.imageDownload}
                  </Button>
                  {canShare && (
                    <Button size="sm" icon={<Share2 className="h-4 w-4" />} onClick={shareImage}>
                      {t.print.imageShare}
                    </Button>
                  )}
                </div>
              )}
            </div>
            {canMakePosters && (
              <div>
                <Button
                  className="w-full"
                  icon={<QrIcon className="h-4 w-4" />}
                  onClick={createQrPoster}
                  loading={imaging === 'poster'}
                  disabled={!layout || !!imaging || (directory && !textMm)}
                >
                  {imaging === 'poster' ? t.print.qrCreating : t.print.qrCreate}
                </Button>
                <p className="mt-2 text-sm leading-snug text-ink-faint" aria-live="polite">
                  {imageFailed === 'poster'
                    ? t.print.qrFailed
                    : qrToken && !qrPending && posterUrl
                      ? t.print.qrCreated(posterUrl)
                      : t.print.qrHint}
                </p>
              </div>
            )}
          </div>
        </aside>

        {/* Preview; when printing, the sheet itself */}
        <Preview widthMm={geo.w} heightMm={geo.h}>
          <Sheet
            sheetRef={sheetRef}
            geo={geo}
            qrUrl={posterUrl}
            heading={heading}
            legend={directory ? 'directory' : 'tree'}
            adopted={adoptedIn(layout)}
          >
            {!layout ? (
              <p className="grid h-full place-items-center font-text italic text-ink-muted">{t.print.layingOut}</p>
            ) : directory ? (
              <DirectoryBody
                widthMm={geo.treeW}
                heightMm={geo.treeH}
                k={geo.k}
                tree={view.tree}
                index={index}
                layout={layout}
                overview={withTree ? overview : null}
                overviewTree={overviewTree}
                highlight={view.highlight}
                detail={detail}
                onFit={setTextMm}
              />
            ) : (
              <div className="grid h-full place-items-center">
                <TreeDrawing layout={layout} scale={scale} tree={view.tree} highlight={view.highlight} />
              </div>
            )}
          </Sheet>
        </Preview>
      </div>
    </div>
  )
}

/** Fit the scaled-down sheet into the available space; full size when printing */
function Preview({ widthMm, heightMm, children }: { widthMm: number; heightMm: number; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [space, setSpace] = useState({ w: 360, h: 600 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => setSpace({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  const w = widthMm * PX_PER_MM
  const h = heightMm * PX_PER_MM
  const wide = space.w >= 600
  const s = Math.min(1, (space.w - 24) / w, wide ? (space.h - 24) / h : Infinity)
  return (
    <div
      ref={box}
      className="flex min-h-0 flex-1 justify-center p-3 md:items-center md:overflow-auto print:block print:p-0"
    >
      <div style={{ width: w * s, height: h * s }} className="shrink-0 print:!h-auto print:!w-auto">
        <div style={{ transform: `scale(${s})`, transformOrigin: 'top left' }} className="print-sheet-holder">
          {children}
        </div>
      </div>
    </div>
  )
}

type Heading = { kicker: string; title: string; lines: string[]; legendLine: string | null }
type HeadingField = 'kicker' | 'title' | 'subtitle'

function useHeading(
  content: Content,
  tree: Tree,
  layout: TreeLayout | null,
  linePerson: string | null,
  pair: { from: string; to: string } | null,
  familyName: string,
): Heading {
  const { index } = useFamily()
  const { lineScope } = useView()
  const { t, locale } = useI18n()
  return useMemo(() => {
    const count = Object.keys(tree.members).length
    const generations = layout ? new Set(layout.cards.map((c) => c.y)).size : 0
    if (content === 'line' && linePerson) {
      const p = index.byId.get(linePerson)
      const depth = lineDepth(index, linePerson)
      const pedigree = lineScope.side === 0 && (lineScope.down === 0 || depth.down === 0)
      return {
        kicker: t.print.kicker(familyName),
        title: pedigree ? t.print.pedigreeOf(p?.name ?? '') : t.print.lineOf(p?.name ?? ''),
        lines: [`${describeLineScope(lineScope, depth, locale)}. ${t.print.peopleInGenerations(count, generations)}`],
        legendLine: pedigree ? null : t.print.directLine,
      }
    }
    if (content === 'relation' && pair) {
      const a = index.byId.get(pair.from)
      const b = index.byId.get(pair.to)
      const c = findConnection(index, pair.from, pair.to)
      const text = a && b && c ? describeRelation(index, c, a, b, null, locale) : null
      return {
        kicker: t.print.kicker(familyName),
        title: t.relation.pair(a?.name ?? '', b?.name ?? ''),
        lines: text
          ? [[text.forward, text.backward].filter(Boolean).join(' '), text.common ?? ''].filter(Boolean)
          : [t.print.noConnection],
        legendLine: null,
      }
    }
    return {
      kicker: t.print.wholeFamilyKicker,
      title: t.print.kicker(familyName),
      lines: [t.print.peopleInGenerations(count, generations)],
      legendLine: null,
    }
  }, [content, tree, layout, linePerson, pair, familyName, index, lineScope, t, locale])
}

/** Resolves after the browser has drawn the next frame */
const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

const adoptedIn = (layout: TreeLayout | null) => !!layout?.connectors.some((c) => c.adopted)

/** Paper with frame, heading and footer; the tree or the directory goes in between */
function Sheet({
  sheetRef,
  geo,
  qrUrl,
  heading,
  legend,
  adopted,
  children,
}: {
  sheetRef: React.Ref<HTMLElement>
  geo: ReturnType<typeof sheetGeometry>
  /** Address for the QR code in the corner; null for none */
  qrUrl: string | null
  heading: Heading
  legend: Style
  adopted: boolean
  children: React.ReactNode
}) {
  const { t, locale } = useI18n()
  const mm = (v: number) => `${v}mm`
  const today = new Date().toLocaleDateString(INTL_TAG[locale], { day: 'numeric', month: 'long', year: 'numeric' })

  return (
    <article
      ref={sheetRef}
      className="print-sheet relative overflow-hidden bg-white text-ink shadow-lifted"
      style={
        {
          width: mm(geo.w),
          height: mm(geo.h),
          padding: mm(geo.margin),
          fontSize: mm(3.3 * geo.k),
          '--sheet-h': mm(geo.h),
        } as React.CSSProperties
      }
    >
      {/* Double frame in the accent colour */}
      <div
        className="relative flex h-full flex-col"
        style={{ border: `${0.45 * geo.k}mm solid rgb(var(--accent))`, padding: mm(geo.pad) }}
      >
        <span
          aria-hidden
          className="pointer-events-none absolute"
          style={{ inset: mm(1.3 * geo.k), border: `${0.18 * geo.k}mm solid rgb(var(--accent) / 0.65)` }}
        />

        <header className="flex flex-col items-center text-center" style={{ height: mm(geo.header) }}>
          {heading.kicker && (
            <p className="max-w-full truncate font-text italic text-ink-muted" style={{ fontSize: '0.95em' }}>
              {heading.kicker}
            </p>
          )}
          {heading.title && (
            <h2
              className="max-w-full whitespace-nowrap font-display leading-[1.1] text-ink"
              style={{
                fontSize: `${titleEm(heading.title, geo.w - 2 * (geo.margin + geo.pad), 3.3 * geo.k)}em`,
                marginTop: '0.1em',
              }}
            >
              {heading.title}
            </h2>
          )}
          <Flourish
            className="text-accent"
            style={{ width: mm(58 * geo.k), height: mm(3.6 * geo.k), margin: '0.35em 0' }}
          />
          {heading.lines.map((l, i) => (
            <p key={i} className="max-w-[85%] font-text leading-snug text-ink-muted" style={{ fontSize: '0.9em' }}>
              {l}
            </p>
          ))}
        </header>

        <div className="min-h-0 flex-1">{children}</div>

        <footer
          className="flex items-end justify-between font-text text-ink-muted"
          style={{ height: mm(geo.footer), fontSize: '0.8em' }}
        >
          <span className="flex items-center" style={{ gap: '1.4em' }}>
            {legend === 'directory' && (
              <>
                <span>* {t.print.born}</span>
                <span>† {t.print.died}</span>
              </>
            )}
            <span className="flex items-center" style={{ gap: '0.4em' }}>
              <Rings /> {t.print.married}
            </span>
            {heading.legendLine && (
              <span className="flex items-center" style={{ gap: '0.4em' }}>
                <span
                  className="inline-block"
                  style={{ width: '1.8em', height: '0.18em', background: 'rgb(var(--accent))' }}
                />
                {heading.legendLine}
              </span>
            )}
            {adopted && (
              <span className="flex items-center" style={{ gap: '0.4em' }}>
                <span
                  className="inline-block"
                  style={{ width: '1.8em', borderTop: '0.12em dashed rgb(var(--line))' }}
                />
                {t.print.adopted}
              </span>
            )}
          </span>
          {qrUrl ? (
            <span className="flex items-end text-right" style={{ gap: '0.9em' }}>
              <span className="leading-snug">
                <span className="block text-ink" style={{ fontSize: '1.1em' }}>
                  {t.print.qrCaption}
                </span>
                <span className="block">{t.print.asOf(today)}</span>
              </span>
              <QrCode text={qrUrl} size={`${geo.qrSize}mm`} />
            </span>
          ) : (
            <span>{t.print.asOf(today)}</span>
          )}
        </footer>
      </div>
    </article>
  )
}
