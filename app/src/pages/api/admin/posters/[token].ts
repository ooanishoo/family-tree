// One QR poster, for admins:
//   DELETE  delete image and entry; the printed code leads nowhere afterwards
import { withAdmin } from '@/lib/auth'
import { deletePoster, isPosterToken } from '@/lib/posters'

export default withAdmin('api/admin/posters/[token]', async (req, res) => {
  const token = Array.isArray(req.query.token) ? req.query.token[0] : req.query.token
  if (!isPosterToken(token)) return res.status(404).json({ error: 'not found' })
  if (req.method !== 'DELETE') {
    res.setHeader('Allow', 'DELETE')
    return res.status(405).end()
  }
  if (!(await deletePoster(token))) return res.status(404).json({ error: 'not found' })
  return res.status(200).json({ ok: true })
})
