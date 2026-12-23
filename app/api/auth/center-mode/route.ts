import { NextResponse } from 'next/server'
import { authOrigin } from '@/lib/auth/request-origin'
import { getWorkProfile } from '@/utils/supabase/active-profile'
import { createClient } from '@/utils/supabase/server'

async function change(request: Request) {
  const deny = (error: string, status = 403) => NextResponse.json({ error }, { status })
  if (request.headers.get('origin') !== authOrigin(request) ||
      request.headers.get('sec-fetch-site') === 'cross-site') return deny('Origen no autoritzat.')
  const client = await createClient()
  const { data: { user }, error } = await client.auth.getUser()
  if (!user || error) return deny('Cal iniciar sessió.', 401)
  const profile = await getWorkProfile(client, user.id)
  if (!profile) return deny('No tens permís per canviar de centre.')
  const entering = request.method === 'POST'
  const expected = 'blocked' in profile ? profile.mode_id : profile.mode?.id
  if (entering ? !('role' in profile && profile.role === 'admin_global') : !expected) {
    return deny('No tens permís per canviar de centre.')
  }
  if (request.headers.get('x-publicat-context') !== (expected ?? 'normal')) {
    return deny('La sessió ha canviat. Actualitza la pàgina.', 409)
  }
  const center = entering ? (await request.json().catch(() => null))?.centerId : null
  if (entering && (typeof center !== 'string' ||
      !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(center))) {
    return deny('El centre no és vàlid.', 400)
  }
  const result = await client.rpc('switch_center', { p_center: center, p_expected: expected ?? null })
  if (result.error) return deny('El centre o la sessió ja no estan disponibles. Actualitza la pàgina.', 409)
  return NextResponse.json({ ok: true }, { headers: { 'Cache-Control': 'no-store' } })
}

export { change as POST, change as DELETE }
