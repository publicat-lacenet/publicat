import { createClient } from '@/utils/supabase/server'
import { getActiveProfile } from '@/utils/supabase/active-profile'
import { findTutorial } from '@/lib/tutorials'

export async function getTutorialAccess(section: string) {
  const supabase = await createClient()
  const { data: { user }, error } = await supabase.auth.getUser()
  if (error || !user) return { status: 401 } as const

  const profile = await getActiveProfile(supabase, user.id)
  if (!profile) return { status: 403 } as const
  const tutorial = findTutorial(section, profile.role)
  if (!tutorial) return { status: 403 } as const

  // Quan hi hagi una versió per a alumnes, caldrà almenys una llista editable.
  if (section === 'llistes' && profile.role === 'editor_alumne') {
    const { data, error } = await supabase
      .from('playlists')
      .select('id')
      .eq('center_id', profile.center_id)
      .eq('is_active', true)
      .eq('is_student_editable', true)
      .limit(1)
      .maybeSingle()
    if (error || !data) return { status: 403 } as const
  }

  return { status: 200, role: profile.role, videoId: tutorial.videoId } as const
}
