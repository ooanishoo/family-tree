/**
 * @jest-environment node
 */
import ELK from 'elkjs/lib/elk.bundled.js'
import { computeTreeLayout } from '@/family/layout/compute'
import { addRelative, starterTree } from '@/family/edit'
import { buildDirectory, roman, topGenerations } from '@/family/directory'
import { buildIndex, type Tree } from '@/family/model'

const elk = new ELK()
const run = (g: unknown) => elk.layout(g as never) as never

/** Grandparents, three children (two married, one in-law with parents), grandchildren */
function family() {
  let t = starterTree()
  const add = (ref: string, relation: 'CHILD' | 'SPOUSE' | 'PARENT', name: string, birth: string) => {
    const r = addRelative(t, ref, { relation, name, gender: 'FEMALE' })
    t = r.tree
    t.members[r.id].profile = { ...t.members[r.id].profile, birthDate: birth }
    return r.id
  }
  const [a, b] = Object.values(t.members).filter((m) => m.childrenIds.length > 0)
  const root = a.id
  const starterChild = Object.values(t.members).find((m) => m.childrenIds.length === 0)!.id
  const c2 = add(root, 'CHILD', 'Kind Zwei', '1955-01-01')
  const c3 = add(root, 'CHILD', 'Kind Drei', '1960-01-01')
  const s1 = add(starterChild, 'SPOUSE', 'Partner Eins', '1949-01-01')
  const s2 = add(c2, 'SPOUSE', 'Partner Zwei', '1954-01-01')
  const inLaw = add(s2, 'PARENT', 'Schwiegermutter', '1925-01-01')
  const g1 = add(starterChild, 'CHILD', 'Enkel Eins', '1975-01-01')
  const g2 = add(c2, 'CHILD', 'Enkel Zwei', '1980-01-01')
  return { tree: t as Tree, ids: { a: a.id, b: b.id, starterChild, c2, c3, s1, s2, inLaw, g1, g2 } }
}

describe('Directory for the poster', () => {
  it('lists everyone once, spouses with their partner, children by family', async () => {
    const { tree, ids } = family()
    const layout = await computeTreeLayout(tree, run)
    const dir = buildDirectory(tree, buildIndex(tree), layout)

    const entries = dir.flatMap((g) => g.families.flatMap((f) => f.entries))
    const listed = entries.flatMap((e) => [e.id, ...(e.spouse && !e.spouseListed ? [e.spouse] : [])])
    expect(new Set(listed).size).toBe(listed.length)
    expect(new Set(listed)).toEqual(new Set(Object.keys(tree.members)))

    // The couple at the top is one entry
    const top = entries.find((e) => e.id === ids.a || e.id === ids.b)!
    expect([top.id, top.spouse].sort()).toEqual([ids.a, ids.b].sort())
    // Married in without parents: listed under the spouse
    expect(entries.find((e) => e.id === ids.starterChild)?.spouse).toBe(ids.s1)
    expect(entries.some((e) => e.id === ids.s1)).toBe(false)
    // Married in with own parents: an entry of their own, the partner only names them
    expect(entries.find((e) => e.id === ids.s2)).toBeTruthy()
    expect(entries.find((e) => e.id === ids.c2)).toMatchObject({ spouse: ids.s2, spouseListed: true })

    // Grandchildren grouped by their parents, in the generation below
    const last = dir[dir.length - 1]
    const kids = last.families.flatMap((f) => f.entries.map((e) => e.id))
    expect(kids.sort()).toEqual([ids.g1, ids.g2].sort())
    expect(last.families).toHaveLength(2)
  })

  it('picks the oldest generations for the small tree', async () => {
    const { tree, ids } = family()
    const layout = await computeTreeLayout(tree, run)
    const top = topGenerations(layout, 100)
    expect(top.size).toBe(Object.keys(tree.members).length)
    const two = topGenerations(layout, 0)
    expect(two.has(ids.g1)).toBe(false)
    expect(two.has(ids.inLaw)).toBe(true)
  })

  it('writes roman numerals', () => {
    expect([1, 2, 4, 9, 14, 40].map(roman)).toEqual(['I', 'II', 'IV', 'IX', 'XIV', 'XL'])
  })
})
