// src/components/print/DirectoryBody.tsx
//
// The wall poster: the oldest generations as a small tree, below it everyone
// in the excerpt as a directory in columns, by generation and family. Three
// levels of detail: life years only; dates and birthplace; everything with job
// and home. The font size is chosen so the directory just fills the sheet; the
// parent learns it to show how readable the print is. Made to be read by older
// eyes: dark text, no small italics, details nearly as large as the names.

import { useLayoutEffect, useMemo, useRef } from 'react'
import type { Person, Tree, TreeIndex } from '@/family/model'
import type { TreeLayout } from '@/family/layout/types'
import { buildDirectory, roman, type DirectoryEntry } from '@/family/directory'
import { formatDate, isDeceased, lifeYears, splitName } from '@/family/format'
import { CountryFlag } from '@/components/ui/CountryFlag'
import { Flourish } from '@/components/ui/Flourish'
import { useI18n } from '@/i18n/I18nProvider'
import { TreeDrawing } from './TreeDrawing'
import { Rings } from './Rings'

const PX_PER_MM = 96 / 25.4
/** Share of the body height the small tree may take */
const TREE_SHARE = 0.3
/** Space between the directory columns */
const GAP_EM = 2.4
/** Printing can set text a hair wider than the screen: leave some room */
const SAFETY = 0.97
/** Darker gold for text: the accent itself is too pale for small type */
const ACCENT_TEXT = 'rgb(var(--accent-deep))'

export type Detail = 'years' | 'dates' | 'all'
/** Narrowest column per level of detail, so a line of details rarely wraps */
const MIN_COLUMN_EM: Record<Detail, number> = { years: 12, dates: 15, all: 16 }

export function DirectoryBody({
  widthMm,
  heightMm,
  k,
  tree,
  index,
  layout,
  overview,
  overviewTree,
  highlight,
  detail,
  onFit,
}: {
  widthMm: number
  heightMm: number
  /** Paper size relative to A4 */
  k: number
  tree: Tree
  index: TreeIndex
  layout: TreeLayout | null
  /** Layout of the oldest generations; null without the small tree */
  overview: TreeLayout | null
  overviewTree: Tree
  highlight: Set<string> | null
  detail: Detail
  /** Font size in mm, or null if the directory does not fit even in small print */
  onFit: (fontMm: number | null) => void
}) {
  const { t } = useI18n()
  const directory = useMemo(() => (layout ? buildDirectory(tree, index, layout) : []), [tree, index, layout])

  // The small tree: as large as possible within its share of the height
  const showTree = !!overview && overview.cards.length > 0
  const treeScale = showTree
    ? Math.min((widthMm * PX_PER_MM) / overview.width, (heightMm * TREE_SHARE * PX_PER_MM) / overview.height, 0.6 * k)
    : 0
  const treeMm = showTree ? (overview.height * treeScale) / PX_PER_MM : 0

  const cols = useRef<HTMLDivElement>(null)
  const report = useRef(onFit)
  report.current = onFit

  useLayoutEffect(() => {
    const el = cols.current
    if (!el || !layout) return
    let cancelled = false
    const fits = (mm: number) => {
      el.style.fontSize = `${mm}mm`
      return el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1
    }
    // Largest font that fits with this many columns, each wide enough for a line of details
    const largest = (count: number): number | null => {
      el.style.columnCount = String(count)
      const minEm = MIN_COLUMN_EM[detail]
      let hi = Math.min(4 + 2 * (k - 1), widthMm / (count * minEm + (count - 1) * GAP_EM))
      let lo = 1.2
      if (hi < lo || !fits(lo)) return null
      if (fits(hi)) return hi
      for (let i = 0; i < 14; i++) {
        const mid = (lo + hi) / 2
        if (fits(mid)) lo = mid
        else hi = mid
      }
      return lo
    }
    const fit = () => {
      if (cancelled) return
      let best: { count: number; mm: number } | null = null
      for (let count = 1; count <= 8; count++) {
        const mm = largest(count)
        if (mm && (!best || mm > best.mm)) best = { count, mm }
      }
      if (!best) {
        el.style.columnCount = String(Math.max(1, Math.round(widthMm / 60)))
        el.style.fontSize = '1.2mm'
        report.current(null)
        return
      }
      el.style.columnCount = String(best.count)
      el.style.fontSize = `${best.mm * SAFETY}mm`
      report.current(best.mm * SAFETY)
    }
    fit()
    // Measure again once the fonts are there
    void document.fonts?.ready.then(fit)
    return () => {
      cancelled = true
    }
  }, [layout, directory, detail, widthMm, heightMm, treeMm, k])

  const name = (id: string | null) => (id ? (index.byId.get(id)?.name ?? '') : '')
  const parentsLabel = (parents: string[]) => {
    const [a, b] = parents.map((id) => splitName(name(id)))
    if (!b) return name(parents[0])
    if (a.surname && a.surname === b.surname) return t.relation.pair(a.given, `${b.given} ${b.surname}`)
    return t.relation.pair(name(parents[0]), name(parents[1]))
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      {showTree && (
        <>
          <div className="flex shrink-0 justify-center" style={{ height: `${treeMm}mm` }}>
            <TreeDrawing layout={overview} scale={treeScale} tree={overviewTree} highlight={highlight} zoom />
          </div>
          <Flourish
            className="shrink-0 self-center text-accent"
            style={{ width: `${58 * k}mm`, height: `${3.6 * k}mm`, margin: `${2.5 * k}mm 0` }}
          />
        </>
      )}

      <div
        ref={cols}
        className="min-h-0 flex-1 overflow-hidden font-text text-ink"
        style={{
          columnGap: `${GAP_EM}em`,
          columnRule: `${0.15 * k}mm solid rgb(var(--accent) / 0.45)`,
          columnFill: 'balance',
          lineHeight: 1.32,
        }}
      >
        {directory.map((generation, g) => (
          <section key={g}>
            <h3
              className="flex items-center font-display"
              style={{
                fontSize: '1.3em',
                gap: '0.5em',
                color: ACCENT_TEXT,
                margin: g ? '0.7em 0 0.35em' : '0 0 0.35em',
                breakAfter: 'avoid',
              }}
            >
              <span className="flex-1" style={{ height: '0.06em', background: 'rgb(var(--accent) / 0.5)' }} />
              {t.print.generation(roman(g + 1))}
              <span className="flex-1" style={{ height: '0.06em', background: 'rgb(var(--accent) / 0.5)' }} />
            </h3>
            {generation.families.map((family) => (
              <div key={family.entries[0].id}>
                {family.parents.length > 0 && (
                  <p
                    className="font-semibold"
                    style={{ fontSize: '0.92em', margin: '0.5em 0 0.2em', color: ACCENT_TEXT, breakAfter: 'avoid' }}
                  >
                    {t.print.childrenOf(parentsLabel(family.parents))}
                  </p>
                )}
                {family.entries.map((e) => (
                  <Entry key={e.id} entry={e} index={index} detail={detail} />
                ))}
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  )
}

function Entry({ entry, index, detail }: { entry: DirectoryEntry; index: TreeIndex; detail: Detail }) {
  const compact = detail === 'years'
  const person = index.byId.get(entry.id)
  const spouse = entry.spouse ? index.byId.get(entry.spouse) : undefined
  if (!person) return null
  return (
    <div style={{ breakInside: 'avoid', paddingBottom: compact ? '0.25em' : '0.45em' }}>
      <NameLine person={person} compact={compact} />
      {!compact && <Details person={person} detail={detail} />}
      {spouse && (
        <div className="flex">
          <span className="shrink-0" style={{ width: '1.5em', paddingTop: '0.1em' }}>
            <Rings color="rgb(var(--accent))" />
          </span>
          <div className="min-w-0">
            <NameLine person={spouse} compact={compact || entry.spouseListed} />
            {!compact && !entry.spouseListed && <Details person={spouse} detail={detail} />}
          </div>
        </div>
      )}
    </div>
  )
}

function NameLine({ person, compact }: { person: Person; compact: boolean }) {
  const { t } = useI18n()
  const { given, surname } = splitName(person.name)
  const maiden = person.profile?.maidenName?.trim()
  const country = person.profile?.country?.trim()
  const years = lifeYears(person)
  return (
    <div>
      <span className="font-semibold">{given || surname}</span>
      {given && surname && <span className="tracking-[0.04em] [font-variant-caps:all-small-caps]"> {surname}</span>}
      {maiden && <span className="text-ink-muted"> {t.print.maiden(maiden)}</span>}
      {country && (
        <span className="inline-block align-middle" style={{ marginLeft: '0.35em', fontSize: '0.75em' }}>
          <CountryFlag country={country} className="!h-[0.75em] !w-[1em]" />
        </span>
      )}
      {compact && years && (
        <span className="whitespace-nowrap text-ink-muted" style={{ fontSize: '0.9em' }}>
          {' '}
          {years}
        </span>
      )}
    </div>
  )
}

function Details({ person, detail }: { person: Person; detail: Detail }) {
  const { t, locale } = useI18n()
  const p = person.profile ?? {}
  const birth = [
    p.birthDate && `* ${formatDate(p.birthDate, locale)}`,
    p.birthPlace?.trim() && t.print.inPlace(p.birthPlace.trim()),
  ]
    .filter(Boolean)
    .join(' ')
  const death = p.deathDate ? `† ${formatDate(p.deathDate, locale)}` : isDeceased(person) ? '†' : ''
  const life = [birth, death].filter(Boolean).join(', ')
  const more =
    detail === 'all'
      ? [p.job?.trim(), p.city?.trim() && t.print.residence(p.city.trim())].filter(Boolean).join(', ')
      : ''
  if (!life && !more) return null
  return (
    <div className="text-ink-muted" style={{ fontSize: '0.92em', paddingLeft: '0.9em' }}>
      {life && <div>{life}</div>}
      {more && <div>{more}</div>}
    </div>
  )
}
