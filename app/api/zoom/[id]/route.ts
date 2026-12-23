import { NextRequest, NextResponse } from 'next/server'
import {
  createZoomAdminClient,
  getZoomSession,
  isZoomReader,
  ZOOM_DETAIL_SELECT,
  ZOOM_SEQUENCE_COLUMNS,
} from '@/lib/zoom/server'
import {
  validateSequencePayload,
  ZoomValidationError,
  ZOOM_BUCKET,
} from '@/lib/zoom/validation'

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession()
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || !isZoomReader(profile.role)) {
    return NextResponse.json({ error: 'No tens accés al mòdul Obre els ulls' }, { status: 403 })
  }

  const { data, error } = await supabase
    .from('zoom_sequences')
    .select(ZOOM_DETAIL_SELECT)
    .eq('id', id)
    .is('deleted_at', null)
    .single()

  if (error || !data) {
    return NextResponse.json({ error: 'Seqüència no trobada' }, { status: 404 })
  }

  let coverUrl: string | null = null
  if (data.cover_storage_path) {
    const admin = createZoomAdminClient()
    const { data: signed } = await admin.storage
      .from(ZOOM_BUCKET)
      .createSignedUrl(data.cover_storage_path, 3600)
    coverUrl = signed?.signedUrl || null
  }

  data.zoom_materials?.sort(
    (a: { position: number }, b: { position: number }) => a.position - b.position
  )
  return NextResponse.json({ sequence: { ...data, cover_url: coverUrl } })
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per editar la seqüència' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const action = body.action as string | undefined

    if (action === 'feature') {
      const { error } = await supabase.rpc('set_zoom_featured', { p_sequence_id: id })
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({ message: 'Seqüència destacada correctament' })
    }

    if (action === 'publish' || action === 'archive') {
      const status = action === 'publish' ? 'published' : 'archived'
      const { error } = await supabase
        .from('zoom_sequences')
        .update({ status, is_featured: false })
        .eq('id', id)
      if (error) return NextResponse.json({ error: error.message }, { status: 400 })
      return NextResponse.json({
        message: status === 'published' ? 'Seqüència publicada' : 'Seqüència arxivada',
      })
    }

    const payload = validateSequencePayload(body)
    const { tag_ids, ...sequenceData } = payload
    const { data: previousTags } = await supabase
      .from('zoom_sequence_tags')
      .select('tag_id')
      .eq('sequence_id', id)
    const previousTagIds = previousTags?.map((row) => row.tag_id) || []

    const restorePreviousTags = async () => {
      await supabase.from('zoom_sequence_tags').delete().eq('sequence_id', id)
      if (previousTagIds.length > 0) {
        await supabase.from('zoom_sequence_tags').insert(
          previousTagIds.map((tagId) => ({ sequence_id: id, tag_id: tagId }))
        )
      }
    }

    const { error: tagsDeleteError } = await supabase
      .from('zoom_sequence_tags')
      .delete()
      .eq('sequence_id', id)
    if (tagsDeleteError) throw tagsDeleteError

    const { error: tagsError } = await supabase
      .from('zoom_sequence_tags')
      .insert(tag_ids.map((tagId) => ({ sequence_id: id, tag_id: tagId })))
    if (tagsError) {
      await restorePreviousTags()
      throw tagsError
    }

    const { data, error } = await supabase
      .from('zoom_sequences')
      .update(sequenceData)
      .eq('id', id)
      .select(ZOOM_SEQUENCE_COLUMNS)
      .single()
    if (error) {
      await restorePreviousTags()
      throw error
    }
    return NextResponse.json({ sequence: data })
  } catch (error) {
    if (error instanceof ZoomValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('[PATCH /api/zoom/[id]]', error)
    return NextResponse.json({ error: 'No s’ha pogut actualitzar la seqüència' }, { status: 500 })
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(_request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per eliminar la seqüència' }, { status: 403 })
  }

  const { error } = await supabase
    .from('zoom_sequences')
    .update({ deleted_at: new Date().toISOString(), is_featured: false })
    .eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ message: 'Seqüència eliminada i pendent de neteja' })
}
