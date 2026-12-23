import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getActiveProfile } from '@/utils/supabase/active-profile'

export async function GET() {
  const db = await createClient()
  const { data: { user } } = await db.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Cal iniciar sessió.' }, { status: 401 })
  const profile = await getActiveProfile(db, user.id)
  if (profile?.role !== 'admin_global') {
    return NextResponse.json({ error: 'Accés denegat.' }, { status: 403 })
  }

  const [{ data, error }, vimeo] = await Promise.all([
    db.rpc('center_statistics'), db.rpc('vimeo_statistics'),
  ])
  if (error || !data) {
    return NextResponse.json({ error: 'No s’han pogut consultar les estadístiques.' }, { status: 503 })
  }
  return NextResponse.json({ ...data, library: vimeo.data, libraryError: !!vimeo.error },
    { headers: { 'Cache-Control': 'private, no-store' } })
}
