import { NextRequest, NextResponse } from 'next/server'
import { createZoomAdminClient, getZoomSession } from '@/lib/zoom/server'
import { readImageDimensions } from '@/lib/image-dimensions'
import { validateCoverDimensions, ZOOM_BUCKET, ZOOM_MAX_COVER_BYTES } from '@/lib/zoom/validation'

function matchesMagic(bytes: Uint8Array, tailBytes: Uint8Array, mime: string) {
  const starts = (...values: number[]) => values.every((value, index) => bytes[index] === value)
  if (mime === 'application/pdf') return starts(0x25, 0x50, 0x44, 0x46)
  if (mime === 'image/png') return starts(0x89, 0x50, 0x4e, 0x47)
  if (mime === 'image/jpeg') return starts(0xff, 0xd8, 0xff)
  if (mime === 'image/webp') {
    return starts(0x52, 0x49, 0x46, 0x46)
      && bytes[8] === 0x57
      && bytes[9] === 0x45
      && bytes[10] === 0x42
      && bytes[11] === 0x50
  }
  if (mime === 'application/vnd.ms-powerpoint') {
    return starts(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)
  }
  if (
    mime === 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    || mime === 'application/vnd.oasis.opendocument.text'
  ) {
    if (!starts(0x50, 0x4b, 0x03, 0x04)) return false
    const decoder = new TextDecoder()
    const containerText = `${decoder.decode(bytes)}${decoder.decode(tailBytes)}`
    if (mime === 'application/vnd.oasis.opendocument.text') {
      return containerText.includes('application/vnd.oasis.opendocument.text')
    }
    return containerText.includes('[Content_Types].xml') && containerText.includes('ppt/')
  }
  return false
}

function responseSize(response: Response) {
  const contentRange = response.headers.get('content-range')
  const rangeMatch = contentRange?.match(/\/(\d+)$/)
  if (rangeMatch) return Number(rangeMatch[1])
  const contentLength = response.headers.get('content-length')
  return contentLength ? Number(contentLength) : null
}

async function removeRejectedUpload(
  supabase: Awaited<ReturnType<typeof getZoomSession>>['supabase'],
  admin: ReturnType<typeof createZoomAdminClient>,
  pending: { id: string; storage_path: string; material_id: string | null }
) {
  await admin.storage.from(ZOOM_BUCKET).remove([pending.storage_path])
  if (pending.material_id) {
    await supabase.from('zoom_materials').delete().eq('id', pending.material_id)
  }
  await supabase.from('zoom_pending_uploads').delete().eq('id', pending.id)
}

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params
  const { supabase, user, profile } = await getZoomSession(_request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per completar pujades' }, { status: 403 })
  }

  const { data: pending, error } = await supabase
    .from('zoom_pending_uploads')
    .select('*')
    .eq('id', id)
    .is('completed_at', null)
    .single()
  if (error || !pending) {
    return NextResponse.json({ error: 'Pujada pendent no trobada' }, { status: 404 })
  }

  const admin = createZoomAdminClient()
  if (new Date(pending.expires_at).getTime() <= Date.now()) {
    await removeRejectedUpload(supabase, admin, pending)
    return NextResponse.json({ error: 'La pujada ha caducat; torna-la a iniciar' }, { status: 410 })
  }

  const { data: signed, error: signedError } = await admin.storage
    .from(ZOOM_BUCKET)
    .createSignedUrl(pending.storage_path, 120)
  if (signedError || !signed?.signedUrl) {
    return NextResponse.json({ error: 'El fitxer encara no està disponible' }, { status: 409 })
  }

  // El marcador de dimensions d'un JPEG pot anar després de les metadades EXIF.
  const probeBytes = pending.upload_kind === 'cover' ? ZOOM_MAX_COVER_BYTES : 128 * 1024
  const response = await fetch(signed.signedUrl, {
    headers: { Range: `bytes=0-${probeBytes - 1}` },
  })
  if (!response.ok) {
    return NextResponse.json({ error: 'No s’ha pogut verificar el fitxer pujat' }, { status: 409 })
  }
  const actualSize = responseSize(response)
  if (actualSize !== null && actualSize !== pending.size_bytes) {
    await removeRejectedUpload(supabase, admin, pending)
    return NextResponse.json(
      { error: 'La mida real del fitxer no coincideix amb la mida declarada' },
      { status: 400 }
    )
  }
  const bytes = new Uint8Array(await response.arrayBuffer())
  let tailBytes = bytes
  if (pending.size_bytes > probeBytes) {
    const tailStart = Math.max(0, pending.size_bytes - probeBytes)
    const tailResponse = await fetch(signed.signedUrl, {
      headers: { Range: `bytes=${tailStart}-${pending.size_bytes - 1}` },
    })
    if (!tailResponse.ok) {
      return NextResponse.json({ error: 'No s’ha pogut verificar el final del fitxer' }, { status: 409 })
    }
    tailBytes = new Uint8Array(await tailResponse.arrayBuffer())
  }
  if (!matchesMagic(bytes, tailBytes, pending.mime_type)) {
    await removeRejectedUpload(supabase, admin, pending)
    return NextResponse.json(
      { error: 'El contingut real del fitxer no coincideix amb el format declarat' },
      { status: 400 }
    )
  }

  if (pending.material_id) {
    const { error: materialError } = await supabase
      .from('zoom_materials')
      .update({ upload_status: 'ready' })
      .eq('id', pending.material_id)
    if (materialError) return NextResponse.json({ error: materialError.message }, { status: 500 })
  } else {
    try {
      validateCoverDimensions(readImageDimensions(bytes, pending.mime_type))
    } catch (error) {
      await removeRejectedUpload(supabase, admin, pending)
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'No s’ha pogut verificar la portada' },
        { status: 400 }
      )
    }
    const { error: coverError } = await supabase
      .from('zoom_sequences')
      .update({
        cover_storage_path: pending.storage_path,
        cover_file_name: pending.original_file_name,
        cover_mime_type: pending.mime_type,
        cover_size_bytes: pending.size_bytes,
        cover_upload_status: 'ready',
      })
      .eq('id', pending.sequence_id)
    if (coverError) return NextResponse.json({ error: coverError.message }, { status: 500 })
  }

  await supabase
    .from('zoom_pending_uploads')
    .update({ completed_at: new Date().toISOString() })
    .eq('id', id)

  if (
    pending.previous_storage_path
    && pending.previous_storage_path !== pending.storage_path
  ) {
    await admin.storage.from(ZOOM_BUCKET).remove([pending.previous_storage_path])
  }

  return NextResponse.json({ message: 'Pujada completada correctament' })
}
