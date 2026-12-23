import Image from 'next/image'
import Link from 'next/link'
import AccessibilityMenu from '@/app/components/ui/AccessibilityMenu'
import TranslationMenu, { type TranslationMenuProps } from '@/app/components/ui/TranslationMenu'
import { usePublicMessages } from './PublicMessages'

export default function PublicHeader({ home = false, ...menu }: TranslationMenuProps & { home?: boolean }) {
  const t = usePublicMessages()
  return (
    <header className="relative z-40 w-full border-b border-[#E5E7EB] bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-4 sm:px-6">
        <Link href="/" className="flex shrink-0 items-center gap-3" aria-label={`PUBLI*CAT, ${t.home}`}>
          <Image src="/logo_videos.png" alt="" width={48} height={48} />
          <span className="hidden text-xl font-semibold tracking-tight text-[#111827] sm:inline">
            {home ? 'PUBLICAT' : 'PUBLI*CAT'}
          </span>
        </Link>
        <div className="flex min-w-0 items-center gap-1 sm:gap-2">
          <TranslationMenu {...menu} />
          <AccessibilityMenu />
          {home && (
            <Link
              href="/login"
              className="rounded-full bg-[#087571] px-3 py-2 text-center text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#065f5c] sm:px-5"
            >
              {t.login}
            </Link>
          )}
        </div>
      </div>
    </header>
  )
}
