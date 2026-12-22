import { NextResponse } from 'next/server'
import { getTutorialAccess } from '@/lib/tutorial-access'

const headers = { 'Cache-Control': 'private, no-store', 'Referrer-Policy': 'no-referrer' }

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ section: string }> }
) {
  const { section } = await params
  const access = await getTutorialAccess(section)
  if (access.status !== 200) {
    const error = access.status === 401 ? 'Cal iniciar sessió' : 'No tens accés a aquest tutorial'
    return NextResponse.json({ error }, { status: access.status, headers })
  }

  const unavailable = () => NextResponse.json(
    { error: 'El vídeo tutorial no està disponible ara mateix. Torna-ho a provar més tard.' },
    { status: 502, headers }
  )
  const token = process.env.VIMEO_ACCESS_TOKEN
  if (!token) return unavailable()

  // Resolem l'enllaç ocult només en obrir el tutorial. No s'envia amb la pàgina.
  const { videoId } = access
  try {
    const response = await fetch(`https://api.vimeo.com/videos/${videoId}?fields=link,privacy.view,status`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.vimeo.*+json;version=3.4' },
      cache: 'no-store',
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) return unavailable()

    const video = await response.json()
    const match = typeof video.link === 'string' && /^https:\/\/vimeo\.com\/(\d+)\/[a-zA-Z0-9]+$/.exec(video.link)
    if (!match || match[1] !== videoId || video.privacy?.view !== 'unlisted' || video.status !== 'available') {
      return unavailable()
    }
    if (_request && new URL(_request.url).searchParams.has('player')) {
      const hash = new URL(video.link).pathname.split('/')[2]
      return NextResponse.json({ player: 'https://player.vimeo.com/video/' + videoId + '?h=' + hash }, { headers })
    }
    return NextResponse.redirect(video.link, { status: 307, headers })
  } catch {
    return unavailable()
  }
}
