// Every QR poster, for the gallery on the admin page (lib/posters.ts)
import { withAdmin } from '@/lib/auth'
import { listPosters } from '@/lib/posters'

export default withAdmin('api/admin/posters', async (req, res) => {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).end()
  }
  return res.status(200).json({ posters: await listPosters() })
})
