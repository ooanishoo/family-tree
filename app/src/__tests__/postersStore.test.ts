/**
 * @jest-environment node
 */
const upload = jest.fn()
const remove = jest.fn()
const insert = jest.fn()

jest.mock('@/lib/supabaseServer', () => ({
  getSupaAdmin: () => ({
    storage: { from: () => ({ upload, remove }) },
    from: () => ({ insert }),
  }),
  supabaseConfig: () => ({ url: 'http://supabase', serviceKey: 'key' }),
}))

import { createPoster } from '@/lib/posters'
import type { PosterSettings } from '@/storage/posterSettings'

const poster = {
  token: 'AbCdEfGhIjKlMnOpQrStUv',
  treeId: 't1',
  title: 'T',
  settings: {} as PosterSettings,
  width: 10,
  height: 10,
  createdBy: 'u1',
}
const image = Buffer.from([0xff, 0xd8, 0xff, 1])

beforeEach(() => {
  jest.resetAllMocks()
  upload.mockResolvedValue({ error: null })
  remove.mockResolvedValue({ error: null })
  insert.mockResolvedValue({ error: null })
})

describe('Storing a QR poster', () => {
  it('stores image and preview without overwriting, then the entry', async () => {
    expect(await createPoster(poster, image, image)).toBe(true)
    expect(upload.mock.calls.map((c) => [c[0], c[2].upsert])).toEqual([
      ['posters/AbCdEfGhIjKlMnOpQrStUv.jpg', false],
      ['posters/AbCdEfGhIjKlMnOpQrStUv.thumb.jpg', false],
    ])
    expect(insert).toHaveBeenCalledWith(expect.objectContaining({ token: poster.token, bytes: 4, tree_id: 't1' }))
    expect(remove).not.toHaveBeenCalled()
  })

  it('leaves no files behind when the entry fails', async () => {
    insert.mockResolvedValue({ error: { code: '500', message: 'down' } })
    await expect(createPoster(poster, image, image)).rejects.toBeTruthy()
    expect(remove).toHaveBeenCalledWith([
      'posters/AbCdEfGhIjKlMnOpQrStUv.jpg',
      'posters/AbCdEfGhIjKlMnOpQrStUv.thumb.jpg',
    ])
  })

  it('reports a taken token without touching the existing files', async () => {
    upload.mockResolvedValueOnce({ error: { statusCode: '409', message: 'The resource already exists' } })
    expect(await createPoster(poster, image, image)).toBe(false)
    expect(remove).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })
})
