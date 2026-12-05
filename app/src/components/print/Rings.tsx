// src/components/print/Rings.tsx
// ⚭ as two interlocking rings, as in the tree (the character is tiny in most fonts)

export function Rings({ color = 'rgb(var(--ink-muted))' }: { color?: string }) {
  return (
    <svg viewBox="0 0 16 10" style={{ width: '1.3em', height: '0.85em' }} aria-hidden>
      <g fill="none" style={{ stroke: color }} strokeWidth="1.2">
        <circle cx="5.6" cy="5" r="3.6" />
        <circle cx="10.4" cy="5" r="3.6" />
      </g>
    </svg>
  )
}
