// QR posters of a tree (lib/posters.ts), for its moderators and for admins:
//   POST (multipart: token, title, settings, width, height, image, thumb)  create one
//   GET ?token=…                                                            its settings, to open it as a template
// The client picks the token, because the QR code is part of the image.
import type { NextApiRequest, NextApiResponse } from 'next'
import { IncomingForm, type Fields, type File, type Files } from 'formidable'
import fs from 'fs'
import { canManage, currentUser, treeAccess } from '@/lib/auth'
import type { UserRow } from '@/lib/accounts'
import { treeIdParam } from '@/lib/ids'
import { logError } from '@/lib/log'
import {
  MAX_POSTER_BYTES,
  MAX_THUMB_BYTES,
  POSTER_PATH,
  createPoster,
  getPoster,
  isJpeg,
  isPosterToken,
} from '@/lib/posters'
import { parsePosterSettings } from '@/storage/posterSettings'

export const config = { api: { bodyParser: false } }

const MAX_SIDE = 20000

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST')
    return res.status(405).end()
  }
  // Checked before reading the body, so nobody without rights can push 25 MB at the server
  let user: UserRow
  let treeId: string
  try {
    const current = await currentUser(req)
    if (!current) return res.status(401).json({ error: 'unauthorized' })
    user = current
    const id = treeIdParam(req.query.id)
    const access = id ? await treeAccess(user, id) : null
    if (!id || !access) return res.status(404).json({ error: 'not found' })
    if (!canManage(access) && !user.is_admin) return res.status(403).json({ error: 'forbidden' })
    treeId = id
  } catch (err) {
    logError('api/trees/[id]/posters', err)
    return res.status(500).json({ error: 'internal error' })
  }

  try {
    if (req.method === 'GET') {
      const token = Array.isArray(req.query.token) ? req.query.token[0] : req.query.token
      const poster = isPosterToken(token) ? await getPoster(token) : null
      if (!poster || poster.treeId !== treeId) return res.status(404).json({ error: 'not found' })
      return res.status(200).json({ title: poster.title, settings: poster.settings })
    }

    let parsed: { fields: Fields; files: Files }
    try {
      parsed = await parseForm(req)
    } catch {
      return res.status(413).json({ error: 'file too large' })
    }
    const field = (name: string) => parsed.fields[name]?.[0]
    const file = (name: string): File | undefined => parsed.files[name]?.[0]
    try {
      const token = field('token')
      const title = (field('title') ?? '').trim().replace(/\s+/g, ' ').slice(0, 200)
      const settings = parsePosterSettings(safeJson(field('settings')))
      const width = Number(field('width'))
      const height = Number(field('height'))
      const image = file('image')
      const thumb = file('thumb')
      if (!isPosterToken(token)) return res.status(400).json({ error: 'invalid token' })
      if (!settings) return res.status(400).json({ error: 'invalid settings' })
      if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= MAX_SIDE)) {
        return res.status(400).json({ error: 'invalid size' })
      }
      if (!image || !thumb || thumb.size > MAX_THUMB_BYTES) return res.status(400).json({ error: 'jpeg only' })
      const [imageBytes, thumbBytes] = await Promise.all([
        fs.promises.readFile(image.filepath),
        fs.promises.readFile(thumb.filepath),
      ])
      if (!isJpeg(imageBytes) || !isJpeg(thumbBytes)) return res.status(400).json({ error: 'jpeg only' })
      const created = await createPoster(
        { token, treeId, title, settings, width, height, createdBy: user.id },
        imageBytes,
        thumbBytes,
      )
      if (!created) return res.status(409).json({ error: 'token taken' })
      return res.status(200).json({ url: POSTER_PATH + token })
    } finally {
      for (const f of Object.values(parsed.files).flat()) if (f) void fs.promises.unlink(f.filepath).catch(() => {})
    }
  } catch (err) {
    logError('api/trees/[id]/posters', err)
    return res.status(500).json({ error: 'internal error' })
  }
}

function parseForm(req: NextApiRequest): Promise<{ fields: Fields; files: Files }> {
  return new Promise((resolve, reject) => {
    const form = new IncomingForm({
      maxFiles: 2,
      maxFileSize: MAX_POSTER_BYTES,
      maxFieldsSize: 64 * 1024,
      filter: ({ mimetype }) => mimetype === 'image/jpeg',
    })
    form.parse(req, (err, fields, files) => (err ? reject(err) : resolve({ fields, files })))
  })
}

function safeJson(text: string | undefined): unknown {
  try {
    return text ? JSON.parse(text) : null
  } catch {
    return null
  }
}
