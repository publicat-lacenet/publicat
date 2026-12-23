import { NextRequest, NextResponse } from 'next/server'
import { getZoomSession } from '@/lib/zoom/server'
import { assertHttpUrl, ZoomValidationError } from '@/lib/zoom/validation'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per afegir materials' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const title = typeof body.title === 'string' ? body.title.trim() : ''
    if (!title) throw new ZoomValidationError('El títol del material és obligatori')

    const { data: last } = await supabase
      .from('zoom_materials')
      .select('position')
      .eq('sequence_id', id)
      .order('position', { ascending: false })
      .limit(1)
      .maybeSingle()
    const position = (last?.position ?? -1) + 1

    let material
    if (body.source_kind === 'catalog_video') {
      if (typeof body.video_id !== 'string') {
        throw new ZoomValidationError('Cal seleccionar un vídeo')
      }
      material = {
        sequence_id: id,
        category: 'video',
        source_kind: 'catalog_video',
        video_id: body.video_id,
        title,
        description: body.description || null,
        position,
      }
    } else if (body.source_kind === 'external_url') {
      if (typeof body.external_url !== 'string') {
        throw new ZoomValidationError('Cal indicar un enllaç')
      }
      assertHttpUrl(body.external_url)
      material = {
        sequence_id: id,
        category: 'link',
        source_kind: 'external_url',
        external_url: body.external_url,
        title,
        description: body.description || null,
        position,
      }
    } else {
      throw new ZoomValidationError('El tipus de material no és vàlid')
    }

    const { data, error } = await supabase
      .from('zoom_materials')
      .insert(material)
      .select()
      .single()
    if (error) return NextResponse.json({ error: error.message }, { status: 400 })
    return NextResponse.json({ material: data }, { status: 201 })
  } catch (error) {
    if (error instanceof ZoomValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    return NextResponse.json({ error: 'No s’ha pogut afegir el material' }, { status: 500 })
  }
}
