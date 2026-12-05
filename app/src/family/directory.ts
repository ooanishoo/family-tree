// src/family/directory.ts
//
// The people of a tree as a directory for the wall poster: by generation (the
// rows of the laid-out tree, oldest first), within a generation by family
// (children of the same parents, in the order of the tree), each person with
// their spouse. Everyone appears exactly once as an entry; someone who married
// in and has no parents in the tree is listed together with their spouse.

import type { TreeLayout } from './layout/types'
import { CARD } from './layout/types'
import { parentsOf, spouseOf, type Tree, type TreeIndex } from './model'

export type DirectoryEntry = {
  id: string
  spouse: string | null
  /** The spouse has an entry of their own (own parents in the tree): only named here */
  spouseListed: boolean
}
/** Children of the same parents; no parents for people at the top of a branch */
export type DirectoryFamily = { parents: string[]; entries: DirectoryEntry[] }
export type DirectoryGeneration = { families: DirectoryFamily[] }

/** Row of each person in the layout (0 = oldest generation) */
export function generationRows(layout: TreeLayout): Map<string, number> {
  const ys = [...new Set(layout.cards.map((c) => c.y))].sort((a, b) => a - b)
  const rank = new Map(ys.map((y, i) => [y, i]))
  return new Map(layout.cards.map((c) => [c.id, rank.get(c.y)!]))
}

export function buildDirectory(tree: Tree, ix: TreeIndex, layout: TreeLayout): DirectoryGeneration[] {
  const inTree = (id: string) => !!tree.members[id]
  const parentsIn = (id: string) => parentsOf(ix, id).filter(inTree)
  const spouseIn = (id: string) => {
    const s = spouseOf(ix, id)
    return s && inTree(s) ? s : null
  }
  const rows = generationRows(layout)
  const cards = layout.cards.filter((c) => inTree(c.id)).sort((a, b) => a.y - b.y || a.x - b.x)

  // People listed under their spouse instead of on their own
  const attached = new Set<string>()
  for (const c of cards) {
    const s = spouseIn(c.id)
    if (!s || attached.has(c.id) || attached.has(s)) continue
    const own = parentsIn(c.id).length > 0
    const other = parentsIn(s).length > 0
    if (!own && other) attached.add(c.id)
    // A couple at the top: the one further left leads
    else if (!own && !other) attached.add(s)
  }

  const out: DirectoryGeneration[] = []
  const keyOf = (ids: string[]) => [...ids].sort().join('|')
  for (const c of cards) {
    if (attached.has(c.id)) continue
    const row = rows.get(c.id) ?? 0
    while (out.length <= row) out.push({ families: [] })
    const parents = parentsIn(c.id)
    const key = keyOf(parents)
    const families = out[row].families
    let family = families.find((f) => keyOf(f.parents) === key)
    if (!family) families.push((family = { parents, entries: [] }))
    const spouse = spouseIn(c.id)
    family.entries.push({ id: c.id, spouse, spouseListed: !!spouse && !attached.has(spouse) })
  }
  return out.filter((g) => g.families.length > 0)
}

/**
 * The oldest generations for the small tree on the poster: as many rows as
 * fit side by side with at most `perRow` cards, at least `min` rows.
 */
export function topGenerations(layout: TreeLayout, perRow: number, min = 2): Set<string> {
  const rows = generationRows(layout)
  const counts: number[] = []
  for (const r of rows.values()) counts[r] = (counts[r] ?? 0) + 1
  let n = 0
  while (n < counts.length && (n < min || (counts[n] ?? 0) <= perRow)) n++
  return new Set([...rows].filter(([, r]) => r < n).map(([id]) => id))
}

/** Width of one card with its gap in layout pixels */
export const CARD_SLOT = CARD.w + 36

/** I, II, III, … */
export function roman(n: number): string {
  const table: Array<[number, string]> = [
    [1000, 'M'],
    [900, 'CM'],
    [500, 'D'],
    [400, 'CD'],
    [100, 'C'],
    [90, 'XC'],
    [50, 'L'],
    [40, 'XL'],
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ]
  let out = ''
  for (const [v, s] of table) {
    while (n >= v) {
      out += s
      n -= v
    }
  }
  return out
}
