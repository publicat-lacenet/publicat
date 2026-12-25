import { belongsToSequence, discardUpload, unreferenced } from '@/lib/zoom/cleanup'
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
    .eq('created_by_user_id', user.id)
    .is('cleanup_started_at', null)
    .is('completed_at', null)
    .single()
  if (error || !pending || !belongsToSequence(pending.storage_path, pending.sequence_id, pending.upload_kind)) {
    return NextResponse.json({ error: 'Pujada pendent no trobada' }, { status: 404 })
  }

  const admin = createZoomAdminClient()
  const rejectUpload = async () => {
    try {
      if (await discardUpload(admin, pending, user.id)) return
    } catch {
      // La reserva o el fitxer es mantenen per revisar-los després.
    }
    console.warn('ZOOM: queda pendent revisar una pujada rebutjada.')
  }
  if (new Date(pending.expires_at).getTime() <= Date.now()) {
    await rejectUpload()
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
    redirect: 'error', signal: AbortSignal.timeout(15000),
    headers: { Range: `bytes=0-${probeBytes - 1}` },
  })
  if (!response.ok || (pending.size_bytes > probeBytes && response.status !== 206)) {
    return NextResponse.json({ error: 'No s’ha pogut verificar el fitxer pujat' }, { status: 409 })
  }
  const actualSize = responseSize(response)
  if (actualSize === null || !Number.isSafeInteger(actualSize)) {
    return NextResponse.json({ error: 'No s’ha pogut comprovar la mida real del fitxer.' }, { status: 409 })
  }
  if (actualSize !== pending.size_bytes) {
    await rejectUpload()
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
      redirect: 'error', signal: AbortSignal.timeout(15000),
      headers: { Range: `bytes=${tailStart}-${pending.size_bytes - 1}` },
    })
    if (tailResponse.status !== 206 || responseSize(tailResponse) !== actualSize) {
      return NextResponse.json({ error: 'No s’ha pogut verificar el final del fitxer' }, { status: 409 })
    }
    tailBytes = new Uint8Array(await tailResponse.arrayBuffer())
  }
  if (bytes.length !== Math.min(probeBytes, actualSize) || tailBytes.length !== bytes.length) {
    return NextResponse.json({ error: 'Lectura incompleta del fitxer.' }, { status: 409 })
  }
  if (!matchesMagic(bytes, tailBytes, pending.mime_type)) {
    await rejectUpload()
    return NextResponse.json(
      { error: 'El contingut real del fitxer no coincideix amb el format declarat' },
      { status: 400 }
    )
  }

  if (pending.upload_kind === 'cover') {
    try {
      validateCoverDimensions(readImageDimensions(bytes, pending.mime_type))
    } catch (error) {
      await rejectUpload()
      return NextResponse.json(
        { error: error instanceof Error ? error.message : 'No s’ha pogut verificar la portada' },
        { status: 400 }
      )
    }
  }

  const { data: saved, error: saveError } = await admin.rpc('finalize_zoom_upload', {
    p_id: pending.id, p_actor: user.id,
    p_expected: {
      sequence_id: pending.sequence_id, material_id: pending.material_id,
      upload_kind: pending.upload_kind, storage_path: pending.storage_path,
      previous_storage_path: pending.previous_storage_path, mime_type: pending.mime_type,
      size_bytes: pending.size_bytes, original_file_name: pending.original_file_name,
    },
  })
  if (saveError || saved !== true) {
    return NextResponse.json(
      { error: 'No s’ha pogut confirmar la pujada. Revisa la seqüència abans de repetir-la.' },
      { status: saveError ? 503 : 409 }
    )
  }

  const previous = pending.previous_storage_path
  if (pending.upload_kind === 'cover' && previous && previous !== pending.storage_path) {
    try {
      if (!belongsToSequence(previous, pending.sequence_id, 'cover') || !(await unreferenced(admin, previous))
          || (await admin.storage.from(ZOOM_BUCKET).remove([previous])).error) {
        console.warn('ZOOM: revisió pendent de la portada anterior.')
      }
    } catch {
      console.warn('ZOOM: no s’ha pogut comprovar la portada anterior.')
    }
  }
  return NextResponse.json({ message: 'Pujada completada correctament' })
}
