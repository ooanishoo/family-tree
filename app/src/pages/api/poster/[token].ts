// The image behind the QR code on a printed sheet, for anyone with the link and
// without an account (lib/posters.ts). Reached as /p/<token> (next.config.js);
// ?size=thumb gives the small preview of the admin gallery.
import type { NextApiRequest, NextApiResponse } from 'next'
import { Readable } from 'stream'
import type { ReadableStream as NodeWebStream } from 'stream/web'
import { logError } from '@/lib/log'
import { isPosterToken, openPoster } from '@/lib/posters'

export const config = { api: { responseLimit: false } }

// A poster never changes; "private" keeps it out of shared caches
const CACHE = 'private, max-age=31536000, immutable'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD')
    return res.status(405).end()
  }
  const token = Array.isArray(req.query.token) ? req.query.token[0] : req.query.token
  if (!isPosterToken(token)) return res.status(404).end()
  try {
    const abort = new AbortController()
    res.on('close', () => abort.abort())
    const thumb = req.query.size === 'thumb'
    const upstream = await openPoster(token, thumb ? 'thumb' : 'full', { method: req.method, signal: abort.signal })
    if (upstream.status !== 200) {
      if (upstream.status >= 500) logError('api/poster', new Error(`storage answered ${upstream.status}`))
      return res.status(404).end()
    }
    res.setHeader('Content-Type', 'image/jpeg')
    if (!thumb) res.setHeader('Content-Disposition', 'inline; filename="Stammbaum.jpg"')
    res.setHeader('Cache-Control', CACHE)
    res.setHeader('X-Robots-Tag', 'noindex')
    const size = upstream.headers.get('content-length')
    if (size) res.setHeader('Content-Length', size)
    res.status(200)
    if (req.method === 'HEAD' || !upstream.body) return res.end()
    Readable.fromWeb(upstream.body as unknown as NodeWebStream)
      .on('error', () => res.destroy())
      .pipe(res)
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') return
    logError('api/poster', err)
    if (!res.headersSent) res.status(500).end()
  }
}
