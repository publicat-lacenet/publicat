'use client'

import HeaderMenu from './HeaderMenu'
import { Check, Globe } from 'lucide-react'
import type { PublicLanguage } from '../layout/PublicPage'
import { usePublicMessages } from '../layout/PublicMessages'

const languages = [
  ['ca', 'Català (original)'],
  ['es', 'Castellano'],
  ['en', 'English'],
  ['oc-aranes', 'Aranés'],
] as const

export interface TranslationMenuProps {
  language: PublicLanguage
  onChange: (language: PublicLanguage) => void
}

export default function TranslationMenu({ language, onChange }: TranslationMenuProps) {
  const t = usePublicMessages()
  return (
    <HeaderMenu label={t.translate} icon={<Globe aria-hidden size={21} />}>
      {(id, close) => (
        <section
          id={id}
          aria-label={t.translate}
          className="absolute right-2 top-full z-50 mt-2 max-h-[calc(100dvh-120px)] w-[min(16rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-2xl border border-t-4 border-gray-200 border-t-[#FEDD2C] bg-white p-2 text-sm shadow-2xl lg:right-0"
        >
          {languages.map(([code, label]) => (
            <button
              type="button"
              key={code}
              lang={code}
              aria-pressed={language === code}
              onClick={() => {
                onChange(code)
                close()
              }}
              className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-3 text-left text-teal-800 hover:bg-gray-50 aria-pressed:bg-teal-50 aria-pressed:font-semibold"
            >
              {label}
              {language === code && <Check size={18} aria-hidden />}
            </button>
          ))}
          <p className="mx-2 mt-2 border-t border-gray-200 px-1 pb-1 pt-3 text-xs leading-relaxed text-gray-600">
            {t.notice}
          </p>
        </section>
      )}
    </HeaderMenu>
  )
}
