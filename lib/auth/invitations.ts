import { createClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

function serverClient(modeId?: string) {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    global: modeId ? { headers: { 'x-publicat-context': modeId } } : undefined,
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  })
}

const failure = (error: string, status = 500) => NextResponse.json({ error }, { status })
const conflict = () => failure('No es pot donar d’alta aquesta adreça. Revisa si ja té compte o invitació.', 409)
const incomplete = () => failure('No s’ha pogut confirmar l’alta completa. Revisa el compte a Auth i el perfil abans de tornar-ho a provar.', 502)
const retryLater = () => failure('Espera cinc minuts entre intents de reenviament.', 429)

interface Invitation {
  email: string
  role: 'admin_global' | 'editor_profe' | 'editor_alumne' | 'display'
  center_id: string | null
  full_name: unknown
  phone?: unknown
}

// Els dos endpoints comproven el perfil actiu i fixen l’abast abans de cridar aquest servei.
export async function inviteProfile(input: Invitation, actorId: string, includeCenter: boolean, modeId?: string) {
  const email = input.email.trim().toLowerCase()
  if (!/^[^\s@]+@[^\s@]+$/.test(email) || email.length > 254 ||
      [input.full_name, input.phone].some(value => value != null && typeof value !== 'string')) {
    return failure('Revisa les dades de la invitació.', 400)
  }
  const admin = serverClient(modeId)
  const { role, center_id } = input
  if (role !== 'admin_global') {
    const center = await admin.from('centers').select('id').eq('id', center_id).eq('is_active', true).maybeSingle()
    if (center.error || !center.data) return failure('El centre no està disponible.', 400)
  }
  const available = await admin.rpc('invitation_email_available', { p_email: email })
  if (available.error) return failure('No s’ha pogut comprovar el compte.', 503)
  if (available.data !== true) return conflict()

  const sent = new Date().toISOString()
  const { data, error } = await admin.auth.admin.inviteUserByEmail(email)
  if (error) {
    if (error.status === 429) return retryLater()
    if (['email_exists', 'user_already_exists'].includes(error.code ?? '')) return conflict()
    return failure('No s’ha pogut enviar la invitació.', 502)
  }

  // Auth i Postgres no comparteixen transacció. Una resposta ambigua mai justifica
  // eliminar un compte ni sobreescriure un perfil existent.
  const account = data?.user
  if (!account?.id || account.email?.toLowerCase() !== email || account.email_confirmed_at ||
      account.last_sign_in_at || !account.invited_at || !account.created_at ||
      !(Date.parse(account.created_at) >= Date.parse(sent) - 30_000)) return incomplete()
  try {
    const result = await admin.from('users').insert({
      id: account.id, email, role, center_id, is_active: true,
      full_name: input.full_name || null, phone: input.phone || null,
      onboarding_status: 'invited', created_by_user_id: actorId,
      invited_at: sent, last_invitation_sent_at: sent,
    }).select(includeCenter ? '*, centers(id,name,zones(id,name))' : '*').single()
    if (result.error || !result.data) return incomplete()
    return NextResponse.json({ user: result.data }, { status: 201 })
  } catch {
    return incomplete()
  }
}

export async function resendInvitation(id: string, center: string | null, modeId?: string) {
  const admin = serverClient(modeId)
  const { data: target, error } = await admin.from('users')
    .select('id,email,center_id,role,is_active,onboarding_status,last_invitation_sent_at,invited_at')
    .eq('id', id).maybeSingle()
  if (error) return failure('No s’ha pogut consultar la invitació.')
  if (!target || (center !== null && (target.center_id !== center || target.role === 'admin_global'))) {
    return failure('Usuari no trobat.', 404)
  }
  if (!target.is_active || target.onboarding_status !== 'invited') return conflict()
  const now = Date.now()
  const previous = target.last_invitation_sent_at ?? target.invited_at
  if (previous && !(now - Date.parse(previous) >= 300_000)) return retryLater()

  const auth = await admin.auth.admin.getUserById(id)
  if (auth.error || !auth.data.user) return failure('No s’ha pogut verificar el compte.', 502)
  const account = auth.data.user
  if (account.id !== id || !account.invited_at || account.email?.toLowerCase() !== target.email.toLowerCase() ||
      account.last_sign_in_at || account.email_confirmed_at) {
    return failure('El compte no admet cap reenviament. Revisa si ja ha iniciat sessió.', 409)
  }

  // Reserva condicional abans d’enviar. Dos intents simultanis no poden guanyar.
  const sent = new Date(now).toISOString()
  let reservation = admin.from('users').update({ last_invitation_sent_at: sent })
    .eq('id', id).eq('email', target.email).eq('role', target.role)
    .eq('is_active', true).eq('onboarding_status', 'invited')
  if (center !== null) reservation = reservation.eq('center_id', center)
  reservation = target.last_invitation_sent_at
    ? reservation.eq('last_invitation_sent_at', target.last_invitation_sent_at)
    : reservation.is('last_invitation_sent_at', null)
  const saved = await reservation.select('id').maybeSingle()
  if (saved.error) return failure('No s’ha pogut reservar el reenviament.', 503)
  if (!saved.data) return retryLater()

  // Mantenim la reserva si Auth no confirma el lliurament per evitar duplicats.
  const result = await admin.auth.admin.inviteUserByEmail(target.email)
  if (result.error || result.data?.user?.id !== id) {
    return failure('No s’ha pogut confirmar el reenviament. Espera cinc minuts abans de repetir-lo.', 502)
  }
  return NextResponse.json({ message: 'Invitació reenviada correctament' })
}
