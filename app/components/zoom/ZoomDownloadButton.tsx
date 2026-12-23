'use client'

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useState } from 'react'
import { Download } from 'lucide-react'
import { downloadZoomPackage } from '@/lib/zoom/download-client'

export default function ZoomDownloadButton({ sequenceId }: { sequenceId: string }) {
  const tr = useTranslation()
  const [loading, setLoading] = useState(false)

  const download = async () => {
    setLoading(true)
    try {
      await downloadZoomPackage(sequenceId)
    } catch (error) {
      alert(error instanceof Error ? error.message : 'No s’ha pogut generar el ZIP')
    } finally {
      setLoading(false)
    }
  }

  return (
    <button
      type="button"
      onClick={download}
      disabled={loading}
      className="inline-flex items-center gap-2 rounded-lg bg-[#F91248] px-4 py-2 font-medium text-white transition hover:bg-[#16AFAA] disabled:opacity-60"
    >
      <Download className="h-4 w-4" />
      {loading ? tr("Preparant el paquet...") : tr("Descarregar ZIP complet")}
    </button>
  )
}
