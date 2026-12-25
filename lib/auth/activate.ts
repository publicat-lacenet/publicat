import type { SupabaseClient } from '@supabase/supabase-js'

export const activationError = 'No s’ha pogut confirmar l’activació del perfil. Torna a iniciar sessió o contacta amb el centre.'

// La identitat la deriva PostgreSQL de la sessió actual. No s'envien dades del perfil.
export async function activateOwnInvitation(client: SupabaseClient) {
  try {
    const { data, error } = await client.rpc('activate_own_invitation')
    if (!error) return data === true
    // Durant la transició no bloquejar comptes ja activats si manca la funció.
    if (error.code !== 'PGRST202') return false
    const { data: identity } = await client.auth.getUser()
    if (!identity.user) return false
    const profile = await client.from('users').select('onboarding_status')
      .eq('id', identity.user.id).eq('is_active', true).maybeSingle()
    return !profile.error && profile.data?.onboarding_status === 'active'
  } catch {
    return false
  }
}
