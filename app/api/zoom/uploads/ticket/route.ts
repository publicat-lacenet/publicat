import { randomUUID } from 'node:crypto'
import { NextRequest, NextResponse } from 'next/server'
import {
  createZoomAdminClient,
  getStorageTusEndpoint,
  getZoomSession,
} from '@/lib/zoom/server'
import {
  safeStorageFileName,
  validateUpload,
  ZoomValidationError,
  ZOOM_BUCKET,
  ZOOM_MAX_FILES,
  ZOOM_MAX_TOTAL_BYTES,
} from '@/lib/zoom/validation'

export async function POST(request: NextRequest) {
  const { supabase, user, profile } = await getZoomSession(request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'No tens permisos per pujar materials' }, { status: 403 })
  }

  try {
    const body = await request.json()
    const kind = body.kind === 'cover' ? 'cover' : 'material'
    const sequenceId = typeof body.sequence_id === 'string' ? body.sequence_id : ''
    if (!sequenceId) throw new ZoomValidationError('Falta la seqüència')

    const upload = validateUpload(kind, {
      fileName: body.file_name,
      mimeType: body.mime_type,
      sizeBytes: body.size_bytes,
      category: body.category,
    })

    const { data: sequence, error: sequenceError } = await supabase
      .from('zoom_sequences')
      .select('id, cover_storage_path, cover_file_name, cover_mime_type, cover_size_bytes')
      .eq('id', sequenceId)
      .is('deleted_at', null)
      .single()
    if (sequenceError || !sequence) {
      return NextResponse.json({ error: 'Seqüència no trobada' }, { status: 404 })
    }

    // Comprovar la compatibilitat de l’esquema abans de signar o crear cap recurs.
    const schema = await supabase.from('zoom_pending_uploads')
      .select('cleanup_started_at', { head: true }).limit(0)
    if (schema.error) {
      return NextResponse.json({ error: 'El servei de pujades d’Obre els ulls no està disponible.' }, { status: 503 })
    }
    const { data: files, error: filesError } = await supabase
      .from('zoom_materials')
      .select('size_bytes')
      .eq('sequence_id', sequenceId)
      .eq('source_kind', 'file')
    if (filesError || !files) {
      return NextResponse.json({ error: 'No s’ha pogut comprovar la capacitat disponible.' }, { status: 503 })
    }
    const fileCount = files.length
    const existingTotal =
      (files || []).reduce((sum, file) => sum + (file.size_bytes || 0), 0)
      + (kind === 'cover' ? 0 : sequence.cover_size_bytes || 0)

    if (kind === 'material' && fileCount >= ZOOM_MAX_FILES) {
      throw new ZoomValidationError('Una seqüència no pot tenir més de 20 fitxers')
    }
    if (existingTotal + upload.sizeBytes > ZOOM_MAX_TOTAL_BYTES) {
      throw new ZoomValidationError('Els fitxers de la seqüència no poden superar els 200 MB')
    }

    const safeName = safeStorageFileName(upload.fileName)
    const storagePath = `${sequenceId}/${kind}/${randomUUID()}-${safeName}`
    let materialId: string | null = null

    if (kind === 'material') {
      const { data: last } = await supabase
        .from('zoom_materials')
        .select('position')
        .eq('sequence_id', sequenceId)
        .order('position', { ascending: false })
        .limit(1)
        .maybeSingle()
      const { data: material, error } = await supabase
        .from('zoom_materials')
        .insert({
          sequence_id: sequenceId,
          category: upload.category,
          source_kind: 'file',
          storage_path: storagePath,
          original_file_name: upload.fileName,
          mime_type: upload.mimeType,
          size_bytes: upload.sizeBytes,
          upload_status: 'pending',
          title:
            typeof body.title === 'string' && body.title.trim()
              ? body.title.trim()
              : upload.fileName,
          description:
            typeof body.description === 'string' && body.description.trim()
              ? body.description.trim()
              : null,
          position: (last?.position ?? -1) + 1,
        })
        .select('id')
        .single()
      if (error || !material) {
        return NextResponse.json({ error: error?.message || 'No s’ha pogut preparar el material' }, { status: 400 })
      }
      materialId = material.id
    }

    const { data: pending, error: pendingError } = await supabase
      .from('zoom_pending_uploads')
      .insert({
        sequence_id: sequenceId,
        material_id: materialId,
        upload_kind: kind,
        storage_path: storagePath,
        previous_storage_path: kind === 'cover' ? sequence.cover_storage_path : null,
        original_file_name: upload.fileName,
        mime_type: upload.mimeType,
        size_bytes: upload.sizeBytes,
        created_by_user_id: user.id,
      })
      .select('id')
      .single()

    if (pendingError || !pending) {
      if (materialId) await supabase.from('zoom_materials').delete().eq('id', materialId)
      return NextResponse.json({ error: 'No s’ha pogut preparar la pujada' }, { status: 500 })
    }

    const admin = createZoomAdminClient()
    const { data: signed, error: signedError } = await admin.storage
      .from(ZOOM_BUCKET)
      .createSignedUploadUrl(storagePath, { upsert: false })

    if (signedError || !signed?.token) {
      await supabase.from('zoom_pending_uploads').delete().eq('id', pending.id)
      if (materialId) await supabase.from('zoom_materials').delete().eq('id', materialId)
      return NextResponse.json({ error: 'No s’ha pogut signar la pujada' }, { status: 500 })
    }

    return NextResponse.json({
      upload_id: pending.id,
      material_id: materialId,
      storage_path: storagePath,
      token: signed.token,
      endpoint: getStorageTusEndpoint(),
      bucket: ZOOM_BUCKET,
    })
  } catch (error) {
    if (error instanceof ZoomValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('[POST /api/zoom/uploads/ticket]', error)
    return NextResponse.json({ error: 'Error inesperat preparant la pujada' }, { status: 500 })
  }
}
