import { NextResponse } from 'next/server'
import { getZoomSession } from '@/lib/zoom/server'

export async function GET() {
  const { supabase, user, profile } = await getZoomSession()
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per seleccionar vídeos' }, { status: 403 })
  }

  const { data, error } = await supabase
    .from('videos')
    .select('id, title, thumbnail_url, duration_seconds, centers(id, name)')
    .eq('is_active', true)
    .eq('status', 'published')
    .eq('is_shared_with_other_centers', true)
    .eq('type', 'content')
    .order('created_at', { ascending: false })
    .limit(200)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ videos: data || [] })
}
