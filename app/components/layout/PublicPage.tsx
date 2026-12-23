'use client'

import { useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
import ca from '@/lib/i18n/ca'
import es from '@/lib/i18n/es'
import en from '@/lib/i18n/en'
import aranese from '@/lib/i18n/oc-aranes'
import { AccessibilityProvider } from '../ui/AccessibilityPreferences'
import PublicHeader from './PublicHeader'
import { PublicMessagesContext } from './PublicMessages'

const messages = { ca, es, en, 'oc-aranes': aranese }
export type PublicLanguage = keyof typeof messages
const storageKey = 'publicat.language'
let temporaryLanguage: PublicLanguage | undefined

function readLanguage(): PublicLanguage {
  if (temporaryLanguage) return temporaryLanguage
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'en' || saved === 'es' || saved === 'oc-aranes') return saved
  } catch {
    // Sense accés a l'emmagatzematge, la preferència dura fins que es recarrega la pàgina.
  }
  return 'ca'
}

function changeLanguage(language: PublicLanguage) {
  try {
    localStorage.setItem(storageKey, language)
    temporaryLanguage = undefined
  } catch {
    temporaryLanguage = language
  }
  window.dispatchEvent(new Event(storageKey))
}

function subscribe(update: () => void) {
  window.addEventListener(storageKey, update)
  window.addEventListener('storage', update)
  return () => {
    window.removeEventListener(storageKey, update)
    window.removeEventListener('storage', update)
  }
}

export default function PublicPage({ home, children }: { home?: boolean; children: ReactNode }) {
  const language = useSyncExternalStore(subscribe, readLanguage, () => 'ca' as const)

  useLayoutEffect(() => {
    document.documentElement.lang = language
    return () => { document.documentElement.lang = 'ca' }
  }, [language])

  return (
    <PublicMessagesContext.Provider value={messages[language]}>
      <AccessibilityProvider>
        <div className="min-h-screen flex flex-col bg-[#F9FAFB]">
          <PublicHeader home={home} language={language} onChange={changeLanguage} />
          {children}
        </div>
      </AccessibilityProvider>
    </PublicMessagesContext.Provider>
  )
}
