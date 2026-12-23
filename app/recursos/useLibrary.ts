'use client'

import { apiFetch } from '@/utils/supabase/center-mode'
import { useEffect, useState } from 'react'
import type { Library } from '@/lib/resources/model'
import { uploadAttachments } from './upload'

export function useLibrary() {
  const [data, setData] = useState<Library>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    fetch('/api/recursos', { signal: controller.signal, cache: 'no-store' }).then(async response => {
      const result = await response.json()
      if (!response.ok) setError(result.error)
      else setData(result)
    }).catch(() => {
      if (!controller.signal.aborted) setError('No s’ha pogut carregar la biblioteca.')
    })
    return () => controller.abort()
  }, [])

  async function save(form: FormData, method: 'POST' | 'PATCH' | 'DELETE', path = '') {
    if (!data || busy) return false
    setBusy(true)
    setError('')
    try {
      if (data.shared) {
        const problem = await uploadAttachments(form)
        if (problem) { setError(problem); return false }
      }
      const response = await apiFetch('/api/recursos' + path, {
        method, body: form, headers: { 'X-Library-Revision': String(data.revision) },
      })
      const result = await response.json()
      if (!response.ok) setError(result.error)
      else setData(result)
      return response.ok
    } catch {
      setError('No s’ha pogut desar el canvi. Comprova la connexió i la mida del fitxer.')
      return false
    } finally { setBusy(false) }
  }
  return { data, error, busy, save, clearError: () => setError('') }
}
