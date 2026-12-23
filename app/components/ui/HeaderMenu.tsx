'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'

interface HeaderMenuProps {
  label: string
  icon: ReactNode
  className?: string
  children: (id: string, close: () => void) => ReactNode
}

export default function HeaderMenu({ label, icon, className = '', children }: HeaderMenuProps) {
  const [open, setOpen] = useState(false)
  const id = useId()
  const container = useRef<HTMLDivElement>(null)
  const triggerId = id + '-trigger'

  function close() {
    setOpen(false)
    document.getElementById(triggerId)?.focus()
  }

  useEffect(() => {
    if (!open) return
    function dismiss(event: Event) {
      if (!container.current?.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('focusin', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('focusin', dismiss)
    }
  }, [open])

  return (
    <div
      ref={container}
      className={`${className} shrink-0 lg:relative`}
      onKeyDown={event => {
        if (open && event.key === 'Escape') {
          event.stopPropagation()
          close()
        }
      }}
    >
      <button
        id={triggerId}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => setOpen(!open)}
        className="flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-full px-2 text-sm font-semibold text-teal-800 hover:bg-teal-50 aria-expanded:bg-teal-50 lg:px-3"
      >
        {icon}
        <span className="hidden lg:inline">{label}</span>
        <ChevronDown aria-hidden size={16} className={`hidden lg:block ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && children(id, close)}
    </div>
  )
}
