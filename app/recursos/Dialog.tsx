import { useTranslation } from '@/app/components/layout/useTranslation'
import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'

export default function Dialog({ title, children, close, busy }: {
  title: string; children: React.ReactNode; close: () => void; busy?: boolean
}) {
  const tr = useTranslation()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => { dialog.close(); document.body.style.overflow = previous }
  }, [])
  return <dialog ref={ref} aria-labelledby="resource-dialog-title"
    onCancel={e => { e.preventDefault(); if (!busy) close() }}
    onClick={e => { if (!busy && e.target === ref.current) close() }}
    className="m-auto max-h-[92dvh] w-[94vw] max-w-3xl rounded-2xl bg-white text-gray-900 shadow-xl backdrop:bg-gray-950/60">
    <div>
      <header className="sticky top-0 z-10 flex items-center justify-between gap-4 border-b border-gray-200 bg-white px-6 py-4">
        <h2 id="resource-dialog-title" className="text-xl font-bold break-words">{title}</h2>
        <button type="button" aria-label={tr("Tanca")} disabled={busy} className="rounded-full p-2 hover:bg-gray-100" onClick={close}><X size={20}/></button>
      </header>
      {children}
    </div>
  </dialog>
}
