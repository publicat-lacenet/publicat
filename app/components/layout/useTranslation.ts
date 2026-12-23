'use client'

import { translators } from '@/lib/i18n/private'
import { useLanguage } from './LanguageProvider'

export function useTranslation() {
  return translators[useLanguage()]
}

export function TranslatedText({ text }: { text: string }) {
  const tr = useTranslation()
  return tr(text)
}
