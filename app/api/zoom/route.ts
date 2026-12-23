import { NextRequest, NextResponse } from 'next/server'
import {
  createZoomAdminClient,
  getZoomSession,
  isZoomReader,
  ZOOM_SEQUENCE_COLUMNS,
} from '@/lib/zoom/server'
import {
  validateSequencePayload,
  ZoomValidationError,
  ZOOM_BUCKET,
} from '@/lib/zoom/validation'

const sequenceSelect = `
  ${ZOOM_SEQUENCE_COLUMNS},
  zoom_sequence_tags (
    tags (id, name)
  ),
  zoom_materials (id)
`

function todayInMadrid() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Madrid',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

async function addCoverUrls<T extends {
  cover_storage_path: string | null
}>(sequences: T[]) {
  const admin = createZoomAdminClient()
  return Promise.all(
    sequences.map(async (sequence) => {
      if (!sequence.cover_storage_path) {
        return { ...sequence, cover_url: null }
      }
      const { data } = await admin.storage
        .from(ZOOM_BUCKET)
        .createSignedUrl(sequence.cover_storage_path, 3600)
      return { ...sequence, cover_url: data?.signedUrl || null }
    })
  )
}

export async function GET(request: NextRequest) {
  const { supabase, user, profile } = await getZoomSession()
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || !isZoomReader(profile.role)) {
    return NextResponse.json({ error: 'No tens accés al mòdul Obre els ulls' }, { status: 403 })
  }

  const params = request.nextUrl.searchParams
  const view = params.get('view') || 'active'
  const today = todayInMadrid()
  let query = supabase
    .from('zoom_sequences')
    .select(sequenceSelect)
    .is('deleted_at', null)

  if (view === 'manage') {
    if (profile.role !== 'admin_global') {
      return NextResponse.json({ error: 'No tens permisos de gestió' }, { status: 403 })
    }
  } else if (view === 'archive') {
    query = query.or(`status.eq.archived,and(status.eq.published,ends_on.lt.${today})`)
  } else {
    query = query
      .eq('status', 'published')
      .lte('starts_on', today)
      .gte('ends_on', today)
  }

  const search = params.get('search')?.trim()
  if (search) {
    const safe = search.replace(/[%_,()]/g, ' ').trim()
    if (safe) {
      query = query.or(
        `title.ilike.%${safe}%,subtitle.ilike.%${safe}%,summary.ilike.%${safe}%`
      )
    }
  }

  const year = params.get('year')
  if (year && /^\d{4}$/.test(year)) {
    query = query
      .gte('publication_month', `${year}-01-01`)
      .lte('publication_month', `${year}-12-31`)
  }

  const month = params.get('month')

  const level = params.get('level')
  if (level && level !== 'all') query = query.eq('education_level', level)

  const tagId = params.get('tagId')
  if (tagId) {
    const { data: taggedRows } = await supabase
      .from('zoom_sequence_tags')
      .select('sequence_id')
      .eq('tag_id', tagId)
    const ids = taggedRows?.map((row) => row.sequence_id) || []
    if (ids.length === 0) return NextResponse.json({ sequences: [] })
    query = query.in('id', ids)
  }

  const ascending = params.get('order') === 'oldest'
  const { data, error } = await query.order('publication_month', { ascending })
  if (error) {
    console.error('[GET /api/zoom]', error)
    return NextResponse.json({ error: 'No s’han pogut carregar les seqüències' }, { status: 500 })
  }

  const filtered =
    month && /^(0[1-9]|1[0-2])$/.test(month)
      ? (data || []).filter((sequence) => sequence.publication_month.slice(5, 7) === month)
      : data || []

  return NextResponse.json({ sequences: await addCoverUrls(filtered) })
}

export async function POST(request: NextRequest) {
  const { supabase, user, profile } = await getZoomSession(request)
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 })
  if (!profile?.is_active || profile.role !== 'admin_global') {
    return NextResponse.json({ error: 'Només l’administrador global pot crear seqüències' }, { status: 403 })
  }

  try {
    const payload = validateSequencePayload(await request.json())
    const { tag_ids, ...sequenceData } = payload
    const { data: sequence, error } = await supabase
      .from('zoom_sequences')
      .insert({
        ...sequenceData,
        status: 'draft',
        created_by_user_id: user.id,
      })
      .select(ZOOM_SEQUENCE_COLUMNS)
      .single()

    if (error || !sequence) {
      console.error('[POST /api/zoom]', error)
      return NextResponse.json({ error: error?.message || 'No s’ha pogut crear la seqüència' }, { status: 500 })
    }

    const { error: tagsError } = await supabase
      .from('zoom_sequence_tags')
      .insert(tag_ids.map((tagId) => ({ sequence_id: sequence.id, tag_id: tagId })))

    if (tagsError) {
      await supabase.from('zoom_sequences').delete().eq('id', sequence.id)
      return NextResponse.json({ error: 'No s’han pogut assignar les etiquetes' }, { status: 500 })
    }

    return NextResponse.json({ sequence }, { status: 201 })
  } catch (error) {
    if (error instanceof ZoomValidationError) {
      return NextResponse.json({ error: error.message }, { status: 400 })
    }
    console.error('[POST /api/zoom]', error)
    return NextResponse.json({ error: 'Error inesperat creant la seqüència' }, { status: 500 })
  }
}
