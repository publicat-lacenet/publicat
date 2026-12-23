'use client'

import HeaderMenu from './HeaderMenu'
import {
  ALargeSmall, BookOpen, Contrast, Link2, ListChevronsUpDown,
  Minus, MoveHorizontal, PersonStanding, Plus, RotateCcw, X,
} from 'lucide-react'
import { usePublicMessages } from '../layout/PublicMessages'
import { defaults, limits, useAccessibility } from './AccessibilityPreferences'

const adjustments = [
  { key: 'size', Icon: ALargeSmall },
  { key: 'lines', Icon: ListChevronsUpDown },
  { key: 'letters', Icon: MoveHorizontal },
] as const

const switches = [
  { key: 'contrast', Icon: Contrast },
  { key: 'links', Icon: Link2 },
  { key: 'reading', Icon: BookOpen },
] as const

const stepClass = 'grid size-9 place-items-center rounded-lg border border-gray-400 text-teal-800 hover:bg-teal-50 aria-disabled:opacity-40'
const sectionClass = 'mb-2 text-xs font-bold uppercase tracking-wider text-teal-800'

function PersonIcon() {
  return <PersonStanding aria-hidden className="shrink-0 rounded-full border-[1.5px]" size={22} />
}

export default function AccessibilityMenu() {
  const t = usePublicMessages()
  const { settings, update } = useAccessibility()
  return (
    <HeaderMenu className="accessibility-menu" label={t.accessibility} icon={<PersonIcon />}>
      {(id, close) => (
        <section
          id={id}
          aria-labelledby={id + '-title'}
          className="absolute right-2 top-full z-50 mt-2 max-h-[calc(100dvh-120px)] w-[min(24rem,calc(100vw-1rem))] overflow-y-auto overscroll-contain rounded-2xl border border-t-4 border-gray-200 border-t-[#FEDD2C] bg-white text-sm text-gray-900 shadow-2xl lg:right-0"
        >
          <div className="flex items-center justify-between border-b border-gray-200 px-4 py-3">
            <h2 id={id + '-title'} className="flex items-center gap-2 text-lg font-bold text-teal-800">
              <PersonIcon /> {t.accessibility}
            </h2>
            <button type="button" className="rounded-full p-2 hover:bg-gray-100" aria-label={t.close} onClick={close}>
              <X aria-hidden size={20} />
            </button>
          </div>
          <div className="space-y-2 px-4 py-4">
            <h3 className={sectionClass}>{t.spacing}</h3>
            {adjustments.map(({ key, Icon }) => {
              const value = settings[key]
              const [min, max] = limits[key]
              return (
                <div key={key} className="flex items-center justify-between gap-2" role="group" aria-label={t[key]}>
                  <span className="flex items-center gap-2">
                    <Icon aria-hidden size={18} className="shrink-0 text-teal-800" />{t[key]}
                  </span>
                  <div className="flex shrink-0 items-center">
                    <button type="button" className={stepClass} aria-disabled={value <= min}
                      aria-label={`${t.decrease} · ${t[key]}`} onClick={() => value > min && update({ ...settings, [key]: value - 10 })}>
                      <Minus aria-hidden size={16} />
                    </button>
                    <output aria-label={t[key]} className="w-[4em] text-center font-semibold tabular-nums">{value}%</output>
                    <button type="button" className={stepClass} aria-disabled={value >= max}
                      aria-label={`${t.increase} · ${t[key]}`} onClick={() => value < max && update({ ...settings, [key]: value + 10 })}>
                      <Plus aria-hidden size={16} />
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
          <div className="border-t border-gray-200 px-4 py-3">
            <h3 className={sectionClass}>{t.display}</h3>
            {switches.map(({ key, Icon }) => (
              <button
                type="button" key={key} role="switch" aria-checked={settings[key]}
                className="flex min-h-11 w-full items-center gap-2 rounded-lg text-left hover:bg-gray-50"
                onClick={() => update({ ...settings, [key]: !settings[key] })}
              >
                <Icon aria-hidden size={18} className="shrink-0 text-teal-800" />
                {t[key]}
                <span aria-hidden className={`ml-auto flex h-6 w-11 shrink-0 items-center rounded-full border p-0.5 ${settings[key] ? 'justify-end border-teal-800 bg-teal-800' : 'border-gray-500 bg-gray-100'}`}>
                  <span className={`size-[18px] rounded-full ${settings[key] ? 'bg-white' : 'bg-gray-600'}`} />
                </span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3 font-semibold">
            <button type="button" className="flex items-center gap-2 rounded-lg py-2 text-teal-800 hover:underline" onClick={() => update(defaults)}>
              <RotateCcw aria-hidden size={16} /> {t.reset}
            </button>
            <button type="button" className="rounded-full bg-teal-800 px-6 py-2.5 text-white hover:bg-teal-900" onClick={close}>
              {t.done}
            </button>
          </div>
        </section>
      )}
    </HeaderMenu>
  )
}
