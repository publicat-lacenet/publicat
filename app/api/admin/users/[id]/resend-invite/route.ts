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

  // Verificar autenticació
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  }

  // Verificar que és admin_global
  const profile = await getActiveProfile(supabase, user.id);

  if (!profile || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'Permís denegat' }, { status: 403 })
  }

  try {
    return await resendInvitation(userId, null)
  } catch {
    return NextResponse.json({ error: 'No s’ha pogut confirmar el reenviament.' }, { status: 502 })
  }
}
