// src/components/print/TreeDrawing.tsx
// The laid-out tree at a fixed scale for the print sheet: lines and cards, no
// animation, nothing to click.
//
// `zoom` scales with CSS zoom instead of a transform. Needed where the drawing
// sits in a column next to other content: there Chrome counts the cards at
// their unscaled positions when printing and shrinks the whole sheet.

import type { Tree } from '@/family/model'
import type { TreeLayout } from '@/family/layout/types'
import { PersonCard } from '@/components/tree/PersonCard'
import { Connectors } from '@/components/tree/Connectors'

export function TreeDrawing({
  layout,
  scale,
  tree,
  highlight,
  zoom = false,
}: {
  layout: TreeLayout
  scale: number
  tree: Tree
  highlight: Set<string> | null
  zoom?: boolean
}) {
  return (
    <div style={{ width: layout.width * scale, height: layout.height * scale }}>
      <div
        className="relative"
        style={
          zoom
            ? { width: layout.width, height: layout.height, zoom: scale }
            : { width: layout.width, height: layout.height, transform: `scale(${scale})`, transformOrigin: 'top left' }
        }
      >
        <Connectors
          width={layout.width}
          height={layout.height}
          connectors={layout.connectors}
          marriages={layout.marriages}
          lineage={highlight}
          drawKey="druck"
          still
        />
        {layout.cards.map((c) => {
          const person = tree.members[c.id]
          if (!person) return null
          return (
            <PersonCard
              key={c.id}
              person={person}
              box={c}
              state={highlight?.has(c.id) ? 'line' : 'normal'}
              isMe={false}
              onSelect={noop}
            />
          )
        })}
      </div>
    </div>
  )
}

const noop = () => {}
