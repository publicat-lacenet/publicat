import { authOrigin } from '@/lib/auth/request-origin'
import { createClient } from '@/utils/supabase/server'
import { NextResponse } from 'next/server'

export async function POST(request: Request) {
  const login = new URL('/login', authOrigin(request))
  const origin = request.headers.get('origin')
  if ((origin !== null && origin !== login.origin) || request.headers.get('sec-fetch-site') === 'cross-site') {
    return NextResponse.json({ error: 'Origen no autoritzat' }, { status: 403 })
  }
  const supabase = await createClient()

  const { data: { user } } = await supabase.auth.getUser()
  if (user) {
    const { data } = await supabase.rpc('get_work_profile')
    const expected = data?.mode?.id ?? data?.mode_id
    if (expected) await supabase.rpc('switch_center', { p_center: null, p_expected: expected })
  }
  await supabase.auth.signOut()

  const response = NextResponse.redirect(login, { status: 303 })

  // Limpiar todas las cookies relacionadas con la autenticación
  const cookiesToClear = [
    'sb-access-token',
    'sb-refresh-token',
    'supabase-auth-token',
    'supabase.auth.token',
  ];

  cookiesToClear.forEach(cookieName => {
    response.cookies.set(cookieName, '', {
      maxAge: 0,
      path: '/',
    });
  });

  return response;
}
