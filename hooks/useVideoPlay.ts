import { useCallback, useRef } from 'react'
import { apiFetch } from '@/utils/supabase/center-mode'

// Una pausa o un segon esdeveniment de Vimeo no han de sumar un altre passi.
export function useVideoPlay(id: string | undefined, screen: boolean) {
  const last = useRef({ id: '', percent: 0 })
  const onPlay = useCallback(() => {
    if (!id || id === last.current.id) return
    last.current = { id, percent: 0 }
    void apiFetch('/api/videos/play', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ video: id, screen }), keepalive: true,
    }).catch(() => {}) // Les estadístiques no poden interrompre el reproductor.
  }, [id, screen])
  const reset = useCallback(() => {
    last.current = { id: '', percent: 0 }
  }, [])
  function onTimeUpdate({ percent }: { percent: number }) {
    if (!id || percent <= 0) return
    // Vimeo no emet ended si la pantalla té un únic vídeo en bucle.
    if (last.current.percent > 0.85 && percent < 0.15) reset()
    onPlay()
    last.current.percent = percent
  }
  return { onPlay, onTimeUpdate, reset }
}
