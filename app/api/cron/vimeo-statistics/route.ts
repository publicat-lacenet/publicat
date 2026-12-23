import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { readVimeoPlays } from '@/lib/vimeo/statistics'

export const maxDuration = 60

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET
  if (!secret || request.headers.get('authorization') !== 'Bearer '+secret) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  }
  const token = process.env.VIMEO_ACCESS_TOKEN
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!token || !url || !key) {
    return NextResponse.json({ error: 'Sincronització no configurada' }, { status: 503 })
  }
  try {
    const plays = await readVimeoPlays(token)
    const db = createClient(url,key,{ auth:{ persistSession:false, autoRefreshToken:false } })
    const { data,error } = await db.rpc('save_vimeo_statistics',{p_plays:plays})
    if (error || !data) throw Error('No s’ha desat la mostra')
    return NextResponse.json(data,{headers:{'Cache-Control':'private, no-store'}})
  } catch {
    return NextResponse.json({error:'No s’han pogut sincronitzar les visualitzacions de Vimeo.'},{status:502})
  }
}
