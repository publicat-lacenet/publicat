import { NextResponse } from 'next/server'
import { createZoomAdminClient, getZoomSession, ZOOM_DETAIL_SELECT } from '@/lib/zoom/server'
import { ZOOM_BUCKET } from '@/lib/zoom/validation'

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession()
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (
    !profile?.is_active
    || !['admin_global', 'editor_profe'].includes(profile.role)
  ) {
    return NextResponse.json(
      { error: 'Només professors i administradors poden descarregar el paquet complet' },
      { status: 403 }
    )
  }

  const { data: sequence, error } = await supabase
    .from('zoom_sequences')
    .select(ZOOM_DETAIL_SELECT)
    .eq('id', id)
    .is('deleted_at', null)
    .single()
  if (error || !sequence) {
    return NextResponse.json({ error: 'Seqüència no trobada' }, { status: 404 })
  }

  const admin = createZoomAdminClient()
  let coverUrl: string | null = null
  if (sequence.cover_storage_path) {
    const { data } = await admin.storage
      .from(ZOOM_BUCKET)
      .createSignedUrl(sequence.cover_storage_path, 3600)
    coverUrl = data?.signedUrl || null
  }

  const materials = await Promise.all(
    (sequence.zoom_materials || [])
      .sort((a: { position: number }, b: { position: number }) => a.position - b.position)
      .map(async (material: {
        source_kind: string
        storage_path: string | null
        original_file_name: string | null
        upload_status: string
        [key: string]: unknown
      }) => {
        if (
          material.source_kind !== 'file'
          || material.upload_status !== 'ready'
          || !material.storage_path
        ) {
          return { ...material, download_url: null }
        }
        const { data } = await admin.storage
          .from(ZOOM_BUCKET)
          .createSignedUrl(material.storage_path, 3600, {
            download: material.original_file_name || true,
          })
        return { ...material, download_url: data?.signedUrl || null }
      })
  )

  return NextResponse.json({
    sequence: {
      ...sequence,
      cover_url: coverUrl,
      zoom_materials: materials,
    },
  })
}
