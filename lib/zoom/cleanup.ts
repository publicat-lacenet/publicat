import type { SupabaseClient } from '@supabase/supabase-js'
import { ZOOM_BUCKET } from './validation'

export async function processZoomLifecycle(admin: SupabaseClient) {
  const result = {
    archived: 0,
    abandoned_uploads: 0,
    deleted_sequences: 0,
    errors: [] as string[],
  }

  const { data: archived, error: archiveError } = await admin.rpc(
    'archive_expired_zoom_sequences'
  )
  if (archiveError) result.errors.push(`Arxivament d’Obre els ulls: ${archiveError.message}`)
  else result.archived = typeof archived === 'number' ? archived : 0

  const { data: pending, error: pendingError } = await admin
    .from('zoom_pending_uploads')
    .select('*')
    .is('completed_at', null)
    .lt('expires_at', new Date().toISOString())

  if (pendingError) {
    result.errors.push(`Pujades pendents d’Obre els ulls: ${pendingError.message}`)
  } else {
    for (const upload of pending || []) {
      const { error: removeError } = await admin.storage
        .from(ZOOM_BUCKET)
        .remove([upload.storage_path])
      if (removeError) {
        result.errors.push(`No s’ha pogut netejar ${upload.storage_path}`)
        continue
      }

      if (upload.material_id) {
        await admin.from('zoom_materials').delete().eq('id', upload.material_id)
      }
      await admin.from('zoom_pending_uploads').delete().eq('id', upload.id)
      result.abandoned_uploads++
    }
  }

  await admin
    .from('zoom_pending_uploads')
    .delete()
    .not('completed_at', 'is', null)
    .lt('completed_at', new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())

  const { data: deleted, error: deletedError } = await admin
    .from('zoom_sequences')
    .select(`
      id,
      cover_storage_path,
      zoom_materials (storage_path)
    `)
    .not('deleted_at', 'is', null)
    .is('storage_deleted_at', null)

  if (deletedError) {
    result.errors.push(`Seqüències eliminades d’Obre els ulls: ${deletedError.message}`)
  } else {
    for (const sequence of deleted || []) {
      const paths = [
        sequence.cover_storage_path,
        ...(sequence.zoom_materials || []).map(
          (material: { storage_path: string | null }) => material.storage_path
        ),
      ].filter((path): path is string => !!path)

      if (paths.length > 0) {
        const { error: removeError } = await admin.storage
          .from(ZOOM_BUCKET)
          .remove(paths)
        if (removeError) {
          result.errors.push(`No s’han pogut netejar els fitxers de ${sequence.id}`)
          continue
        }
      }

      await admin
        .from('zoom_sequences')
        .update({ storage_deleted_at: new Date().toISOString() })
        .eq('id', sequence.id)
      result.deleted_sequences++
    }
  }

  return result
}
