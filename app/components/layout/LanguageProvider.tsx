'use client'

import { createContext, useContext, useLayoutEffect, useSyncExternalStore, type ReactNode } from 'react'
import ca from '@/lib/i18n/ca'
import es from '@/lib/i18n/es'
import en from '@/lib/i18n/en'
import aranese from '@/lib/i18n/oc-aranes'
import { PublicMessagesContext } from './PublicMessages'

const messages = { ca, es, en, 'oc-aranes': aranese }
export type Language = keyof typeof messages
const storageKey = 'publicat.language'
let temporaryLanguage: Language | undefined

function readLanguage(): Language {
  if (temporaryLanguage) return temporaryLanguage
  try {
    const saved = localStorage.getItem(storageKey)
    if (saved === 'en' || saved === 'es' || saved === 'oc-aranes') return saved
  } catch {
    // Sense accés a l'emmagatzematge, la preferència dura fins que es recarrega la pàgina.
  }
  return 'ca'
}

export function changeLanguage(language: Language) {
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

const LanguageContext = createContext<Language>('ca')

export function useLanguage() {
  return useContext(LanguageContext)
}

export default function LanguageProvider({ children }: { children: ReactNode }) {
  const language = useSyncExternalStore(subscribe, readLanguage, () => 'ca' as const)

  useLayoutEffect(() => {
    document.documentElement.lang = language
    return () => { document.documentElement.lang = 'ca' }
  }, [language])

  return (
    <LanguageContext.Provider value={language}>
      <PublicMessagesContext.Provider value={messages[language]}>
        {children}
      </PublicMessagesContext.Provider>
    </LanguageContext.Provider>
  )
}
