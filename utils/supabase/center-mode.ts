// Context immutable durant la vida del document. Un formulari antic mai
// adopta la nova sessió quan una altra pestanya canvia de centre.
let context: string | undefined
let actor: string | undefined

export function bindContext(userId: string, modeId?: string) {
  const next = modeId ?? 'normal'
  if (context && (context !== next || actor !== userId)) {
    window.location.reload()
    return false
  }
  context = next
  actor = userId
  return true
}

export function apiFetch(input: string, init?: RequestInit) {
  if (!init?.method || ['GET', 'HEAD'].includes(init.method.toUpperCase()) ||
      !input.startsWith('/api/')) return fetch(input, init)
  const headers = new Headers(init.headers)
  headers.set('x-publicat-context', context ?? 'pending')
  return fetch(input, { ...init, headers })
}

export async function switchCenter(centerId?: string, modeId?: string) {
  const response = await fetch('/api/auth/center-mode', {
    method: centerId ? 'POST' : 'DELETE',
    headers: { 'Content-Type': 'application/json', 'x-publicat-context': modeId ?? 'normal' },
    body: centerId ? JSON.stringify({ centerId }) : undefined,
  })
  if (!response.ok) throw new Error((await response.json()).error || 'No s’ha pogut canviar de centre.')
  try {
    localStorage.setItem('publicat.contextChanged', crypto.randomUUID())
  } catch {
    // El servidor també comprova el context quan el navegador bloqueja l’emmagatzematge.
  }
  window.location.replace(centerId ? '/contingut' : '/admin')
}
