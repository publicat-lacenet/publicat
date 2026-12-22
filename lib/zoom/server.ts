import { createClient as createAdminClient } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/server'

// Excloem els camps històrics de totes les respostes de l'aplicació.
export const ZOOM_SEQUENCE_COLUMNS = `
  id, title, subtitle, summary, objectives_text, activities_text, recommendations_text,
  publication_month, starts_on, ends_on, education_level, status, published_at, is_featured,
  cover_storage_path, cover_file_name, cover_mime_type, cover_size_bytes, cover_upload_status,
  created_at, updated_at
`

export const ZOOM_DETAIL_SELECT = `
  ${ZOOM_SEQUENCE_COLUMNS},
  zoom_sequence_tags (tags (id, name)),
  zoom_materials (*, videos (id, title, vimeo_url, thumbnail_url, duration_seconds))
`

export type ZoomRole =
  | 'admin_global'
  | 'editor_profe'
  | 'editor_alumne'
  | 'display'

export async function getZoomSession() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return { supabase, user: null, profile: null }
  }

  const { data: profile } = await supabase
    .from('users')
    .select('role, center_id, is_active')
    .eq('id', user.id)
    .single()

  return {
    supabase,
    user,
    profile: profile as {
      role: ZoomRole
      center_id: string | null
      is_active: boolean
    } | null,
  }
}

export function isZoomReader(role: ZoomRole | undefined) {
  return !!role && ['admin_global', 'editor_profe', 'editor_alumne'].includes(role)
}

export function createZoomAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) {
    throw new Error('La configuració de Supabase del servidor és incompleta')
  }
  return createAdminClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

export function getStorageTusEndpoint() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL no està configurada')
  const parsed = new URL(url)
  const projectId = parsed.hostname.split('.')[0]
  return `https://${projectId}.storage.supabase.co/storage/v1/upload/resumable/sign`
}
