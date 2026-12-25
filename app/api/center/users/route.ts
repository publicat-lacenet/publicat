import { inviteProfile } from '@/lib/auth/invitations'
import { getActiveProfile, serviceContext } from '@/utils/supabase/active-profile';
import { createClient } from '@/utils/supabase/server'
import { createClient as createAdminClient } from '@supabase/supabase-js'
import { NextResponse } from 'next/server'

// GET /api/center/users - Llistar usuaris del centre de l'usuari autenticat
export async function GET(request: Request) {
  const supabase = await createClient()

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (!profile || !['editor_profe', 'admin_global'].includes(profile.role)) {
    return NextResponse.json(
      { error: 'Només editor_profe o admin_global poden accedir a aquesta ruta' },
      { status: 403 }
    )
  }

  if (!profile.center_id) {
    return NextResponse.json(
      { error: 'Usuari sense centre assignat' },
      { status: 400 }
    )
  }

  const { searchParams } = new URL(request.url)
  const roleFilter = searchParams.get('role')
  const statusFilter = searchParams.get('is_active')
  const search = searchParams.get('search')

  const supabaseAdmin = createAdminClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!, serviceContext(profile))

  let query = supabaseAdmin
    .from('users')
    .select('*')
    .eq('center_id', profile.center_id)
    .neq('role', 'admin_global')
    .order('created_at', { ascending: false })

  if (roleFilter) {
    query = query.eq('role', roleFilter)
  }

  if (statusFilter !== null && statusFilter !== undefined) {
    const isActive = statusFilter === 'true'
    query = query.eq('is_active', isActive)
  }

  if (search) {
    query = query.or(`email.ilike.%${search}%,full_name.ilike.%${search}%`)
  }

  const { data: users, error } = await query

  if (error) {
    console.error('Error fetching center users:', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ users }, { status: 200 })
}

// POST /api/center/users - Crear usuari al centre i enviar invitació
export async function POST(request: Request) {
  const supabase = await createClient(request)

  const {
    data: { user },
  } = await supabase.auth.getUser()

  if (!user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (!profile || !['editor_profe', 'admin_global'].includes(profile.role)) {
    return NextResponse.json(
      { error: 'Només editor_profe o admin_global poden crear usuaris' },
      { status: 403 }
    )
  }

  if (!profile.center_id) {
    return NextResponse.json(
      { error: 'Usuari sense centre assignat' },
      { status: 400 }
    )
  }

  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Dades d’invitació no vàlides.' }, { status: 400 })
  }
  const { email, full_name, role } = body

  if (typeof email !== 'string' || !email.includes('@')) {
    return NextResponse.json(
      { error: 'Email vàlid és obligatori' },
      { status: 400 }
    )
  }

  if (!role || !['editor_profe', 'editor_alumne', 'display'].includes(role)) {
    return NextResponse.json(
      { error: 'Rol vàlid és obligatori (editor_profe, editor_alumne, display)' },
      { status: 400 }
    )
  }

  try {
    return await inviteProfile({ email, full_name, role, center_id: profile.center_id }, user.id, false, profile.mode?.id)
  } catch {
    return NextResponse.json({ error: 'No s’ha pogut confirmar l’alta. Revisa el compte abans de repetir-la.' }, { status: 502 })
  }
}
