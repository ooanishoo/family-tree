// QR posters on the admin page (lib/posters.ts): every exported sheet whose image
// is online behind the QR code printed on it. Admins see the preview and the code,
// load the JPG, open its settings as a template in the export, or delete it (the
// printed code leads nowhere afterwards). Loads on its own, apart from the overview.

import { useCallback, useEffect, useState } from 'react'
import { Download, ExternalLink, LayoutTemplate, QrCode as QrIcon, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/manage/parts'
import { QrCode } from '@/components/print/QrCode'
import { useI18n } from '@/i18n/I18nProvider'
import { INTL_TAG } from '@/i18n/locales'
import type { PosterView } from '@/lib/posters'

export function PostersCard() {
  const { t, locale } = useI18n()
  const [posters, setPosters] = useState<PosterView[] | null>(null)
  const [failed, setFailed] = useState(false)
  const [shown, setShown] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)

  const load = useCallback(async () => {
    const res = await fetch('/api/admin/posters', { cache: 'no-store' })
    if (!res.ok) return setFailed(true)
    setFailed(false)
    setPosters(((await res.json()) as { posters: PosterView[] }).posters)
  }, [])
  useEffect(() => {
    void load()
  }, [load])

  const remove = async (p: PosterView) => {
    if (!window.confirm(t.admin.posterConfirmDelete(p.title))) return
    setDeleting(p.token)
    const res = await fetch(`/api/admin/posters/${p.token}`, { method: 'DELETE' })
    setDeleting(null)
    if (!res.ok) setFailed(true)
    await load()
  }

  const date = (iso: string) => new Date(iso).toLocaleDateString(INTL_TAG[locale], { dateStyle: 'medium' })
  const origin = typeof window === 'undefined' ? '' : window.location.origin

  return (
    <Card title={t.admin.postersTitle}>
      <p className="mb-3 text-sm text-ink-muted">{t.admin.postersHint}</p>
      {failed && <p className="mb-2 text-sm text-danger">{t.common.retry}</p>}
      {posters && posters.length === 0 && <p className="text-sm italic text-ink-faint">{t.admin.postersEmpty}</p>}
      <ul className="grid gap-3 sm:grid-cols-2">
        {posters?.map((p) => {
          const link = `/p/${p.token}`
          return (
            <li key={p.token} className="flex gap-3 rounded-control border border-card-rule bg-card p-2.5">
              <a href={link} target="_blank" rel="noreferrer" className="shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={`/api/poster/${p.token}?size=thumb`}
                  alt=""
                  loading="lazy"
                  className="w-24 rounded-sm border border-card-rule bg-white object-contain"
                  style={{ aspectRatio: `${p.width} / ${p.height}` }}
                />
              </a>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <div className="min-w-0">
                  <p className="truncate font-text text-[16px] font-semibold text-ink">{p.title}</p>
                  <p className="text-[13px] leading-snug text-ink-muted">
                    {p.treeGone ? t.admin.posterTreeGone : p.tree}
                    <br />
                    {t.admin.posterMeta(date(p.createdAt), p.createdBy ?? '–')}
                    <br />
                    {t.admin.posterSize(
                      p.width.toLocaleString(INTL_TAG[locale]),
                      p.height.toLocaleString(INTL_TAG[locale]),
                      (p.bytes / 1e6).toLocaleString(INTL_TAG[locale], { maximumFractionDigits: 1 }),
                    )}
                  </p>
                </div>
                {shown === p.token && (
                  <div className="self-start rounded-sm bg-white p-4">
                    <QrCode text={origin + link} size="9rem" />
                  </div>
                )}
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    size="sm"
                    icon={<QrIcon className="h-4 w-4" />}
                    onClick={() => setShown(shown === p.token ? null : p.token)}
                    aria-expanded={shown === p.token}
                  >
                    {t.admin.posterShowQr}
                  </Button>
                  <a
                    href={link}
                    download
                    className="inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-sm text-accent-deep hover:underline"
                  >
                    <Download className="h-4 w-4" /> {t.admin.posterDownload}
                  </a>
                  <a
                    href={link}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-sm text-accent-deep hover:underline"
                  >
                    <ExternalLink className="h-4 w-4" /> {t.admin.posterOpen}
                  </a>
                  {!p.treeGone && p.treeId && (
                    <a
                      href={`/tree/${p.treeId}?poster=${p.token}`}
                      className="inline-flex items-center gap-1.5 rounded-control px-2.5 py-1.5 text-sm text-accent-deep hover:underline"
                    >
                      <LayoutTemplate className="h-4 w-4" /> {t.admin.posterTemplate}
                    </a>
                  )}
                  <Button
                    size="sm"
                    variant="quiet"
                    icon={<Trash2 className="h-4 w-4" />}
                    loading={deleting === p.token}
                    onClick={() => void remove(p)}
                  >
                    {t.admin.posterDelete}
                  </Button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
