import { NextResponse } from 'next/server'
import {
  createZoomAdminClient,
  getZoomSession,
  isZoomReader,
} from '@/lib/zoom/server'
import { ZOOM_BUCKET } from '@/lib/zoom/validation'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession()
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || !isZoomReader(profile.role)) {
    return NextResponse.json({ error: 'No tens accés a aquest material' }, { status: 403 })
  }

  const { data: material, error } = await supabase
    .from('zoom_materials')
    .select(`
      id,
      source_kind,
      storage_path,
      external_url,
      original_file_name,
      upload_status,
      videos (vimeo_url)
    `)
    .eq('id', id)
    .single()
  if (error || !material) {
    return NextResponse.json({ error: 'Material no trobat' }, { status: 404 })
  }

  if (material.source_kind === 'file') {
    if (material.upload_status !== 'ready' || !material.storage_path) {
      return NextResponse.json({ error: 'El fitxer encara no està disponible' }, { status: 409 })
    }
    const admin = createZoomAdminClient()
    const { data, error: signedError } = await admin.storage
      .from(ZOOM_BUCKET)
      .createSignedUrl(material.storage_path, 300, {
        download: material.original_file_name || true,
      })
    if (signedError || !data?.signedUrl) {
      return NextResponse.json({ error: 'No s’ha pogut preparar la descàrrega' }, { status: 500 })
    }
    return NextResponse.json({ url: data.signedUrl })
  }

  if (material.source_kind === 'external_url' && material.external_url) {
    return NextResponse.json({ url: material.external_url })
  }

  const video = Array.isArray(material.videos)
    ? material.videos[0]
    : material.videos
  if (video?.vimeo_url) return NextResponse.json({ url: video.vimeo_url })
  return NextResponse.json({ error: 'El recurs no té cap enllaç disponible' }, { status: 404 })
}
