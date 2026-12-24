import type { UserRole } from '@/utils/supabase/AuthContext'

type Tutorial = {
  section: string
  roles: UserRole[]
  videoId: string
}

// Només per a ús del servidor. Cada perfil rep exclusivament la seva versió.
const tutorials: Tutorial[] = [
  { section: 'contingut', roles: ['admin_global', 'editor_profe'], videoId: '1257779672' },
  { section: 'llistes', roles: ['admin_global', 'editor_profe'], videoId: '1257302782' },
  { section: 'visor', roles: ['admin_global', 'editor_profe'], videoId: '1257575066' },
]

export function findTutorial(section: string, role: UserRole) {
  return tutorials.find(t => t.section === section && t.roles.includes(role))
}

export function isTutorialVideo(videoId: string) {
  return tutorials.some(t => t.videoId === videoId)
}
