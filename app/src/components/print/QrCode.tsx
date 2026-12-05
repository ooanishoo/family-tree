// src/components/print/QrCode.tsx
// A QR code as one SVG path: sharp at any print size and in the JPG.

import { useMemo } from 'react'
import qrcode from 'qrcode-generator'

/** `size` is any CSS length: millimetres on the sheet, pixels on screen */
export function QrCode({ text, size }: { text: string; size: string }) {
  const { d, n } = useMemo(() => {
    const qr = qrcode(0, 'M')
    qr.addData(text)
    qr.make()
    const n = qr.getModuleCount()
    let d = ''
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`
    return { d, n }
  }, [text])
  return (
    <svg
      viewBox={`0 0 ${n} ${n}`}
      style={{ width: size, height: size, display: 'block' }}
      shapeRendering="crispEdges"
      role="img"
      aria-label={text}
    >
      <path d={d} fill="rgb(var(--ink))" />
    </svg>
  )
}
