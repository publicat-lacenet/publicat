import type { SupabaseClient } from '@supabase/supabase-js'
import type { UserRole } from './AuthContext'

export type CenterMode = { id: string; name: string; expiresAt: string }
type ActiveProfile = { role: UserRole; center_id: string | null; mode?: CenterMode }
type Blocked = { blocked: true; mode_id: string }
const roles: UserRole[] = ['admin_global', 'editor_profe', 'editor_alumne', 'display']

// L'RPC resol public.users i la sessió del JWT. No accepta identitats del client.
export async function getWorkProfile(
  supabase: SupabaseClient, userId: string
): Promise<ActiveProfile | Blocked | null> {
  const { data, error } = await supabase.rpc('get_work_profile')
  if (error || !data || data.actor_id !== userId) return null
  if (data.blocked && data.mode_id) return { blocked: true, mode_id: data.mode_id }
  if (!roles.includes(data.role) || (data.role !== 'admin_global' && !data.center_id)) return null
  if (data.mode && (data.role !== 'editor_profe' || !data.mode.id)) return null
  return { role: data.role, center_id: data.center_id, ...(data.mode && { mode: data.mode }) }
}

export async function getActiveProfile(
  supabase: SupabaseClient, userId: string
): Promise<ActiveProfile | null> {
  const result = await getWorkProfile(supabase, userId)
  return result && !('blocked' in result) ? result : null
}

// Només després de validar el perfil. El trigger audita també les escriptures de servei.
export function serviceContext(profile: ActiveProfile) {
  return profile.mode ? { global: { headers: { 'x-publicat-context': profile.mode.id } } } : {}
}
