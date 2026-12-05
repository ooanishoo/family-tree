/**
 * @jest-environment node
 */
import http from 'http'
import type { AddressInfo } from 'net'
import type { NextApiRequest, NextApiResponse } from 'next'

jest.mock('@/lib/auth', () => {
  const actual = jest.requireActual('@/lib/auth')
  const currentUser = jest.fn()
  return {
    ...actual,
    currentUser,
    treeAccess: jest.fn(),
    withAdmin:
      (_name: string, handler: (req: unknown, res: NextApiResponse, user: unknown) => unknown) =>
      async (req: unknown, res: NextApiResponse) => {
        const user = await currentUser(req)
        if (!user?.is_admin) return res.status(403).json({ error: 'forbidden' })
        return handler(req, res, user)
      },
  }
})
jest.mock('@/lib/log', () => ({ logError: jest.fn() }))
jest.mock('@/lib/posters', () => ({
  ...jest.requireActual('@/lib/posters'),
  createPoster: jest.fn(),
  getPoster: jest.fn(),
  listPosters: jest.fn(),
  deletePoster: jest.fn(),
  openPoster: jest.fn(),
}))

import * as auth from '@/lib/auth'
import * as posters from '@/lib/posters'
import treePosters from '@/pages/api/trees/[id]/posters'
import adminList from '@/pages/api/admin/posters'
import adminOne from '@/pages/api/admin/posters/[token]'
import serve from '@/pages/api/poster/[token]'
import { newPosterToken } from '@/components/print/sheetImage'
import { parsePosterSettings, type PosterSettings } from '@/storage/posterSettings'

const mocked = (f: unknown) => f as jest.Mock
const TREE = '3f2c9a1e-8b7d-4c6a-9e1f-2a3b4c5d6e7f'
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4])
const SETTINGS: PosterSettings = {
  content: 'all',
  style: 'directory',
  detail: 'dates',
  withTree: true,
  paper: 'P40x50',
  orientation: 'portrait',
  texts: { title: 'Familie Mustermann' },
  linePerson: null,
  pair: null,
}

type Handler = (req: NextApiRequest, res: NextApiResponse) => unknown

/** Runs an API handler behind a real HTTP server, so multipart bodies are parsed for real */
async function call(handler: Handler, query: Record<string, string>, init: RequestInit = {}) {
  const server = http.createServer((req, res) => {
    const r = res as unknown as NextApiResponse & { statusCode: number }
    r.status = (code: number) => {
      r.statusCode = code
      return r
    }
    r.json = (body: unknown) => {
      res.setHeader('Content-Type', 'application/json')
      res.end(JSON.stringify(body))
      return r
    }
    Object.assign(req, { query })
    void handler(req as NextApiRequest, r)
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  try {
    const { port } = server.address() as AddressInfo
    const res = await fetch(`http://127.0.0.1:${port}/`, init)
    const text = await res.text()
    return { status: res.status, body: text ? safeJson(text) : null, headers: res.headers }
  } finally {
    server.close()
  }
}
const safeJson = (text: string) => {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}

function posterForm(token: string, overrides: Record<string, string | Blob> = {}) {
  const form = new FormData()
  const fields: Record<string, string | Blob> = {
    token,
    title: '  Familie   Mustermann ',
    settings: JSON.stringify(SETTINGS),
    width: '3577',
    height: '4472',
    image: new Blob([JPEG], { type: 'image/jpeg' }),
    thumb: new Blob([JPEG], { type: 'image/jpeg' }),
    ...overrides,
  }
  for (const [k, v] of Object.entries(fields)) {
    if (v instanceof Blob) form.append(k, v, `${k}.jpg`)
    else form.append(k, v)
  }
  return form
}

beforeEach(() => {
  jest.resetAllMocks()
  mocked(auth.currentUser).mockResolvedValue({ id: 'u1', is_admin: false })
  mocked(auth.treeAccess).mockResolvedValue('moderator')
  mocked(posters.createPoster).mockResolvedValue(true)
})

describe('Poster tokens and settings', () => {
  it('tokens are 22 URL-safe characters and different every time', () => {
    const a = newPosterToken()
    expect(posters.isPosterToken(a)).toBe(true)
    expect(newPosterToken()).not.toBe(a)
    expect(posters.isPosterToken('../../etc/passwd')).toBe(false)
  })
  it('settings are checked and cut to size', () => {
    expect(parsePosterSettings(SETTINGS)).toEqual(SETTINGS)
    expect(parsePosterSettings({ ...SETTINGS, style: 'evil' })).toBeNull()
    expect(parsePosterSettings('x')).toBeNull()
    const long = parsePosterSettings({ ...SETTINGS, texts: { title: 'x'.repeat(2000), other: 1 }, paper: 'A9' })
    expect(long?.texts.title).toHaveLength(500)
    expect(long?.paper).toBeNull()
  })
})

describe('Creating a QR poster', () => {
  it('stores image, preview and settings for a moderator', async () => {
    const token = newPosterToken()
    const res = await call(treePosters, { id: TREE }, { method: 'POST', body: posterForm(token) })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ url: `/p/${token}` })
    const [poster, image, thumb] = mocked(posters.createPoster).mock.calls[0]
    expect(poster).toMatchObject({
      token,
      treeId: TREE,
      title: 'Familie Mustermann',
      settings: SETTINGS,
      width: 3577,
      height: 4472,
      createdBy: 'u1',
    })
    expect(Buffer.compare(image, JPEG)).toBe(0)
    expect(Buffer.compare(thumb, JPEG)).toBe(0)
  })

  it('is for moderators and admins only', async () => {
    mocked(auth.treeAccess).mockResolvedValue('editor')
    const denied = await call(treePosters, { id: TREE }, { method: 'POST', body: posterForm(newPosterToken()) })
    expect(denied.status).toBe(403)
    mocked(auth.currentUser).mockResolvedValue({ id: 'a1', is_admin: true })
    const admin = await call(treePosters, { id: TREE }, { method: 'POST', body: posterForm(newPosterToken()) })
    expect(admin.status).toBe(200)
    mocked(auth.treeAccess).mockResolvedValue(null)
    const stranger = await call(treePosters, { id: TREE }, { method: 'POST', body: posterForm(newPosterToken()) })
    expect(stranger.status).toBe(404)
  })

  it('refuses bad tokens, settings and files, and taken tokens', async () => {
    const post = (form: FormData) => call(treePosters, { id: TREE }, { method: 'POST', body: form })
    const token = newPosterToken()
    expect((await post(posterForm('short'))).status).toBe(400)
    expect((await post(posterForm(token, { settings: '{"style":"x"}' }))).status).toBe(400)
    expect((await post(posterForm(token, { width: '0' }))).status).toBe(400)
    const png = new Blob([Buffer.from([0x89, 0x50, 0x4e, 0x47])], { type: 'image/png' })
    expect((await post(posterForm(token, { image: png }))).status).toBe(400)
    const fake = new Blob([Buffer.from('<svg/>')], { type: 'image/jpeg' })
    expect((await post(posterForm(token, { image: fake }))).status).toBe(400)
    mocked(posters.createPoster).mockResolvedValueOnce(false)
    expect((await post(posterForm(token))).status).toBe(409)
    expect(mocked(posters.createPoster)).toHaveBeenCalledTimes(1)
  })

  it('hands out the settings of a poster of this tree as a template', async () => {
    const token = newPosterToken()
    mocked(posters.getPoster).mockResolvedValue({ token, treeId: TREE, title: 'T', settings: SETTINGS })
    const res = await call(treePosters, { id: TREE, token })
    expect(res.status).toBe(200)
    expect(res.body).toEqual({ title: 'T', settings: SETTINGS })
    mocked(posters.getPoster).mockResolvedValue({ token, treeId: 'other', title: 'T', settings: SETTINGS })
    expect((await call(treePosters, { id: TREE, token })).status).toBe(404)
  })
})

describe('Admin gallery', () => {
  it('lists and deletes posters for admins only', async () => {
    mocked(posters.listPosters).mockResolvedValue([{ token: 't' }])
    expect((await call(adminList, {})).status).toBe(403)
    mocked(auth.currentUser).mockResolvedValue({ id: 'a1', is_admin: true })
    const list = await call(adminList, {})
    expect(list.body).toEqual({ posters: [{ token: 't' }] })

    const token = newPosterToken()
    mocked(posters.deletePoster).mockResolvedValue(true)
    expect((await call(adminOne, { token }, { method: 'DELETE' })).status).toBe(200)
    expect(mocked(posters.deletePoster)).toHaveBeenCalledWith(token)
    mocked(posters.deletePoster).mockResolvedValue(false)
    expect((await call(adminOne, { token }, { method: 'DELETE' })).status).toBe(404)
  })
})

describe('Serving a poster', () => {
  it('needs no account, gives only the image, and the preview on request', async () => {
    const token = newPosterToken()
    mocked(posters.openPoster).mockResolvedValue(new Response(JPEG, { status: 200 }))
    const res = await call(serve, { token })
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/jpeg')
    expect(res.headers.get('x-robots-tag')).toBe('noindex')
    expect(mocked(posters.openPoster).mock.calls[0][1]).toBe('full')
    expect(mocked(auth.currentUser)).not.toHaveBeenCalled()

    mocked(posters.openPoster).mockResolvedValue(new Response(JPEG, { status: 200 }))
    await call(serve, { token, size: 'thumb' })
    expect(mocked(posters.openPoster).mock.calls[1][1]).toBe('thumb')

    mocked(posters.openPoster).mockResolvedValue(new Response(null, { status: 400 }))
    expect((await call(serve, { token })).status).toBe(404)
    expect((await call(serve, { token: '../x' })).status).toBe(404)
  })
})
