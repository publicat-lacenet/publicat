import { NextResponse } from 'next/server'
import { authOrigin } from '@/lib/auth/request-origin'
import { createClient } from '@/utils/supabase/server'
import { getActiveProfile } from '@/utils/supabase/active-profile'

export async function POST(request: Request) {
  const forbidden = () => NextResponse.json({ error: 'Accés denegat.' }, { status: 403 })
  if (request.headers.get('origin') !== authOrigin(request)) return forbidden()
  const db = await createClient(request)
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Cal iniciar sessió.' }, { status: 401 })
  const profile = await getActiveProfile(db, user.id)
  if (!profile) return forbidden()

  const body = await request.json().catch(() => null)
  if (typeof body?.video !== 'string' || !/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(body.video)
    || typeof body.screen !== 'boolean') {
    return NextResponse.json({ error: 'Reproducció no vàlida.' }, { status: 400 })
  }
  if (profile.role === 'display' && !body.screen) return forbidden()
  const { error } = await db.rpc('record_video_play', { p_video: body.video, p_screen: body.screen })
  if (error) return NextResponse.json({ error: 'No s’ha pogut registrar la reproducció.' }, { status: 503 })
  return NextResponse.json({ ok: true })
}
