import { NextRequest, NextResponse } from 'next/server'
import { getZoomSession } from '@/lib/zoom/server'

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per reordenar materials' }, { status: 403 })
  }

  const body = await request.json()
  const ids = Array.isArray(body.material_ids)
    ? body.material_ids.filter((value: unknown): value is string => typeof value === 'string')
    : []
  const { data: existing } = await supabase
    .from('zoom_materials')
    .select('id')
    .eq('sequence_id', id)
  const existingRows = existing || []
  if (
    ids.length !== existingRows.length
    || new Set(ids).size !== ids.length
    || existingRows.some((row) => !ids.includes(row.id))
  ) {
    return NextResponse.json({ error: 'L’ordre de materials no és vàlid' }, { status: 400 })
  }

  for (let index = 0; index < ids.length; index++) {
    const { error } = await supabase
      .from('zoom_materials')
      .update({ position: index + 1000 })
      .eq('id', ids[index])
      .eq('sequence_id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }
  for (let index = 0; index < ids.length; index++) {
    const { error } = await supabase
      .from('zoom_materials')
      .update({ position: index })
      .eq('id', ids[index])
      .eq('sequence_id', id)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ message: 'Materials reordenats' })
}
