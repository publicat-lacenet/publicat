import { NextRequest, NextResponse } from 'next/server'
import { createZoomAdminClient, getZoomSession } from '@/lib/zoom/server'
import { ZOOM_BUCKET } from '@/lib/zoom/validation'

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per editar materials' }, { status: 403 })
  }

  const body = await request.json()
  const updates: Record<string, unknown> = {}
  if (typeof body.title === 'string' && body.title.trim()) updates.title = body.title.trim()
  if (typeof body.description === 'string' || body.description === null) {
    updates.description = body.description || null
  }
  if (Number.isInteger(body.position) && body.position >= 0) updates.position = body.position

  const { data, error } = await supabase
    .from('zoom_materials')
    .update(updates)
    .eq('id', id)
    .select()
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 400 })
  return NextResponse.json({ material: data })
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(_request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per eliminar materials' }, { status: 403 })
  }

  const { data: material } = await supabase
    .from('zoom_materials')
    .select('storage_path')
    .eq('id', id)
    .single()

  if (material?.storage_path) {
    const admin = createZoomAdminClient()
    const { error: storageError } = await admin.storage
      .from(ZOOM_BUCKET)
      .remove([material.storage_path])
    if (storageError) {
      return NextResponse.json(
        { error: 'No s’ha pogut eliminar el fitxer de Storage' },
        { status: 502 }
      )
    }
  }

  const { error } = await supabase.from('zoom_materials').delete().eq('id', id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ message: 'Material eliminat' })
}
