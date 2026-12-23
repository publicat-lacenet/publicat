'use client'

import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'

const storageKey = 'publicat.accessibility.v1'
export const defaults = {
  size: 100, lines: 100, letters: 100,
  contrast: false, links: false, reading: false,
}
type Preferences = typeof defaults

export const limits = {
  size: [80, 150],
  lines: [90, 150],
  letters: [90, 150],
}

function readPreferences(): Preferences {
  if (typeof window === 'undefined') return defaults
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? 'null')
    if (!saved) return defaults
    const result = { ...defaults }
    for (const key of ['size', 'lines', 'letters'] as const) {
      const [min, max] = limits[key]
      const value = saved[key]
      if (Number.isInteger(value) && value % 10 === 0 && value >= min && value <= max) {
        result[key] = value
      }
    }
    for (const key of ['contrast', 'links', 'reading'] as const) {
      result[key] = saved[key] === true
    }
    return result
  } catch {
    return defaults
  }
}

const AccessibilityContext = createContext<{
  settings: Preferences
  update: (next: Preferences) => void
} | null>(null)

export function useAccessibility() {
  const context = useContext(AccessibilityContext)
  if (!context) throw new Error('Falta el proveïdor d’accessibilitat')
  return context
}

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState(readPreferences)
  const pathname = usePathname()
  const passive = pathname === '/pantalla' || pathname === '/pantalla/landing'

  useLayoutEffect(() => {
    if (passive) return
    const root = document.documentElement
    const { size, lines, letters, contrast, links, reading } = settings
    const options = [
      size !== 100 && 'size', lines !== 100 && 'lines', letters !== 100 && 'letters',
      contrast && 'contrast', links && 'links', reading && 'reading',
    ].filter(Boolean)
    if (!options.length) return

    root.dataset.accessibility = options.join(' ')
    root.style.setProperty('--a11y-scale', String(size / 100))
    root.style.setProperty('--a11y-lines', String(lines / 100))
    root.style.setProperty('--a11y-letters', (letters - 100) / 500 + 'em')
    return () => {
      delete root.dataset.accessibility
      root.style.removeProperty('--a11y-scale')
      root.style.removeProperty('--a11y-lines')
      root.style.removeProperty('--a11y-letters')
    }
  }, [settings, passive])

  function update(next: Preferences) {
    setSettings(next)
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // Si el navegador bloqueja l’emmagatzematge, mantenim els canvis en memòria.
    }
  }

  return (
    <AccessibilityContext.Provider value={{ settings, update }}>
      {children}
    </AccessibilityContext.Provider>
  )
}
