// src/lib/posters.ts
//
// QR posters: an exported sheet whose image anyone with the QR code printed on it
// can open at /p/<token>, without an account. The link leads to this one image,
// never to the tree. Moderators and admins create them in the export dialog;
// admins see them all on the admin page (supabase/setup.sql, table posters).
//
// The image lies in the private storage bucket under posters/<token>.jpg, with a
// small preview next to it. The link depends on the domain and these files only:
// after a move to another host or database, copy the posters/ folder of the bucket
// (and the table, for the gallery) and every printed code keeps working. Posters
// never change, so a code always shows what was printed; they stay when their tree
// is deleted, until an admin deletes them.

import { getSupaAdmin, supabaseConfig } from './supabaseServer'
import type { PosterSettings } from '@/storage/posterSettings'

export const POSTER_PATH = '/p/'
export const MAX_POSTER_BYTES = 25 * 1024 * 1024
export const MAX_THUMB_BYTES = 1024 * 1024

/** 128 random bits, URL-safe: short enough for a small QR code, impossible to guess */
export const isPosterToken = (value: unknown): value is string =>
  typeof value === 'string' && /^[A-Za-z0-9_-]{22}$/.test(value)

export const isJpeg = (bytes: Uint8Array) =>
  bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff

export type PosterVariant = 'full' | 'thumb'
const storageKey = (token: string, variant: PosterVariant) =>
  variant === 'full' ? `posters/${token}.jpg` : `posters/${token}.thumb.jpg`

const db = () => getSupaAdmin()
const bucket = () => getSupaAdmin().storage.from('media')

export type NewPoster = {
  token: string
  treeId: string
  title: string
  settings: PosterSettings
  width: number
  height: number
  createdBy: string
}

/** Stores image, preview and entry; false if the token is taken. Nothing is left behind on failure. */
export async function createPoster(poster: NewPoster, image: Buffer, thumb: Buffer): Promise<boolean> {
  const stored: string[] = []
  try {
    for (const [variant, body] of [
      ['full', image],
      ['thumb', thumb],
    ] as const) {
      const key = storageKey(poster.token, variant)
      const { error } = await bucket().upload(key, body, { upsert: false, contentType: 'image/jpeg' })
      if (error) {
        if (isDuplicate(error)) return false
        throw error
      }
      stored.push(key)
    }
    const { error } = await db().from('posters').insert({
      token: poster.token,
      tree_id: poster.treeId,
      title: poster.title,
      settings: poster.settings,
      width: poster.width,
      height: poster.height,
      bytes: image.length,
      created_by: poster.createdBy,
    })
    if (error) {
      if (error.code === '23505') return false
      throw error
    }
    stored.length = 0
    return true
  } finally {
    // Only after a failure: no file without an entry
    if (stored.length) await bucket().remove(stored)
  }
}

function isDuplicate(error: unknown) {
  const e = error as { statusCode?: string | number; status?: number; message?: string }
  return String(e.statusCode) === '409' || e.status === 409 || /exists|duplicate/i.test(e.message ?? '')
}

export type PosterView = {
  token: string
  title: string
  treeId: string | null
  tree: string | null
  /** The tree is in the trash or gone: no template */
  treeGone: boolean
  settings: PosterSettings
  width: number
  height: number
  bytes: number
  createdBy: string | null
  createdAt: string
}

type PosterRow = {
  token: string
  title: string
  tree_id: string | null
  settings: PosterSettings
  width: number
  height: number
  bytes: number
  created_at: string
  trees: { name: string; deleted_at: string | null } | null
  users: { name: string } | null
}

const COLUMNS = 'token,title,tree_id,settings,width,height,bytes,created_at,trees(name,deleted_at),users(name)'

const view = (r: PosterRow): PosterView => ({
  token: r.token,
  title: r.title,
  treeId: r.tree_id,
  tree: r.trees?.name ?? null,
  treeGone: !r.tree_id || !r.trees || !!r.trees.deleted_at,
  settings: r.settings,
  width: r.width,
  height: r.height,
  bytes: r.bytes,
  createdBy: r.users?.name ?? null,
  createdAt: r.created_at,
})

/** Every QR poster, newest first (admin page) */
export async function listPosters(): Promise<PosterView[]> {
  const { data, error } = await db().from('posters').select(COLUMNS).order('created_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as unknown as PosterRow[]).map(view)
}

export async function getPoster(token: string): Promise<PosterView | null> {
  const { data, error } = await db().from('posters').select(COLUMNS).eq('token', token).maybeSingle()
  if (error) throw error
  return data ? view(data as unknown as PosterRow) : null
}

/** Deletes entry and files; the printed code leads nowhere afterwards. False if there was none. */
export async function deletePoster(token: string): Promise<boolean> {
  const { data, error } = await db().from('posters').delete().eq('token', token).select('token')
  if (error) throw error
  const { error: removeError } = await bucket().remove([storageKey(token, 'full'), storageKey(token, 'thumb')])
  if (removeError) throw removeError
  return (data ?? []).length === 1
}

/** Fetches an image from storage; the response status says whether it exists */
export async function openPoster(
  token: string,
  variant: PosterVariant,
  init: { method?: string; signal?: AbortSignal } = {},
): Promise<Response> {
  const { url, serviceKey } = supabaseConfig()
  return fetch(`${url}/storage/v1/object/authenticated/media/${storageKey(token, variant)}`, {
    method: init.method ?? 'GET',
    signal: init.signal,
    headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey },
  })
}
