import { resendInvitation } from '@/lib/auth/invitations'
import { getActiveProfile } from '@/utils/supabase/active-profile';
import { createClient } from '@/utils/supabase/server'
import { NextRequest, NextResponse } from 'next/server'

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const supabase = await createClient(_request)
  const { id: userId } = await params

  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (!profile || !['editor_profe', 'admin_global'].includes(profile.role)) {
    return NextResponse.json({ error: 'Permís denegat' }, { status: 403 })
  }

  if (!profile.center_id) {
    return NextResponse.json(
      { error: 'Usuari sense centre assignat' },
      { status: 400 }
    )
  }

  try {
    return await resendInvitation(userId, profile.center_id, profile.mode?.id)
  } catch {
    return NextResponse.json({ error: 'No s’ha pogut confirmar el reenviament.' }, { status: 502 })
  }
}
