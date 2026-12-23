'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useState } from 'react'
import { ArrowLeft, LogIn } from 'lucide-react'
import { switchCenter } from '@/utils/supabase/center-mode'

type Props = { centerId: string; name: string; modeId?: never } | { modeId: string; centerId?: never }

export default function CenterModeButton(props: Props) {
  const tr = useTranslation()
  const [busy, setBusy] = useState(false)
  const entering = 'name' in props
  async function change() {
    setBusy(true)
    try {
      await switchCenter(props.centerId, props.modeId)
    } catch (error) {
      setBusy(false)
      window.alert(error instanceof Error ? error.message : 'No s’ha pogut canviar de centre.')
    }
  }

  return (
    <button type="button" aria-busy={busy} disabled={busy} onClick={change}
      aria-label={entering ? tr('Entrar com a centre') + ' · ' + props.name : tr("Tornar a l’administració")}
      className="inline-flex shrink-0 items-center gap-2 rounded-lg border border-black/15 bg-white px-3 py-2 text-sm font-medium text-[#111827] hover:bg-gray-50 disabled:opacity-60">
      {entering ? <LogIn size={16} /> : <ArrowLeft size={16} />}
      {busy && entering ? tr("Canviant…") : entering ? tr("Entrar com a centre") :
        <>
          <span className="hidden sm:inline xl:hidden">{tr("Tornar")}</span>
          <span className="hidden xl:inline">{tr("Tornar a l’administració")}</span>
        </>}
    </button>
  )
}
