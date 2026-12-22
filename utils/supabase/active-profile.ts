import type { SupabaseClient } from '@supabase/supabase-js'
import type { UserRole } from './AuthContext'

type ActiveProfile = { role: UserRole; center_id: string | null }
const roles: UserRole[] = ['admin_global', 'editor_profe', 'editor_alumne', 'display']

// L'identificador ha de provenir de supabase.auth.getUser().
export async function getActiveProfile(
  supabase: SupabaseClient,
  userId: string
): Promise<ActiveProfile | null> {
  const { data, error } = await supabase
    .from('users')
    .select('role, center_id, is_active')
    .eq('id', userId)
    .single()

  if (error || data?.is_active !== true || !roles.includes(data.role)) return null
  if (data.role !== 'admin_global' && !data.center_id) return null
  return { role: data.role, center_id: data.center_id }
}
