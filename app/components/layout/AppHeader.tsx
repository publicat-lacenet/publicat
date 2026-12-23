'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import CenterModeButton from './CenterModeButton'
import TranslationMenu from '@/app/components/ui/TranslationMenu'
import AccessibilityMenu from '@/app/components/ui/AccessibilityMenu'
import Link from 'next/link';
import Image from 'next/image';
import { useAuth } from '@/utils/supabase/useAuth';
import { AlertTriangle, LogOut } from 'lucide-react';

const ROLE_LABELS: Record<string, string> = {
  admin_global: 'Admin Global',
  editor_profe: 'Editor Professor',
  editor_alumne: 'Editor Alumne',
  display: 'Display',
};

export default function AppHeader() {
  const tr = useTranslation()
  const { user, role, loading, error, centerMode } = useAuth();

  // Mostrar el rol incluso mientras carga si ya está disponible
  const displayRole = error
    ? 'Error de sessió'
    : role
    ? (ROLE_LABELS[role] || role)
    : (loading ? 'Carregant...' : 'Sense rol');

  return (
    <>
      {/* Error banner */}
      {error && (
        <div className="fixed top-0 left-0 right-0 bg-red-50 border-b-2 border-red-300 px-6 py-2 z-[60] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            <span className="text-red-600 text-sm font-medium">{tr(error)}</span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => window.location.reload()}
              className="px-3 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700 transition-colors"
            >
              {tr("Refrescar")}
            </button>
            <form action="/auth/signout" method="post" className="inline">
              <button
                type="submit"
                className="px-3 py-1 text-xs bg-gray-600 text-white rounded hover:bg-gray-700 transition-colors"
              >
                {tr("Tancar sessió")}
              </button>
            </form>
          </div>
        </div>
      )}

      <header className={`h-[60px] ${centerMode ? "bg-[#FEDD2C]" : "bg-white"} border-b border-[var(--color-border)] fixed left-0 right-0 z-50 ${error ? 'top-[44px]' : 'top-0'}`}>
        <div className="h-full px-1 min-[380px]:px-2 sm:px-3 md:px-6 flex items-center justify-between gap-1 sm:gap-3">
          {/* Logo */}
          <Link href="/dashboard" className={`flex shrink-0 items-center gap-3 ${centerMode ? 'max-[380px]:hidden' : ''}`}>
            <Image
              src="/logo_videos.png"
              alt={tr("Logo PUBLI*CAT")}
              width={40}
              height={40}
            />
            <span className={`hidden ${centerMode ? 'xl:inline' : 'lg:inline'} text-xl font-semibold tracking-tight text-[#111827] font-[family-name:var(--font-montserrat)]`}>
              PUBLI*CAT
            </span>
          </Link>

          {centerMode ? (
            <div className="flex min-w-0 flex-1 items-center justify-center gap-1 sm:gap-3">
              <div className="@container min-w-0 flex-1 text-center">
                <Link href="/dashboard" className="block truncate text-sm font-bold" title={centerMode.name}>
                  <span className="hidden @min-[22rem]:inline">{tr("Mode centre ·")} </span>{centerMode.name}
                </Link>
                <p className="truncate text-xs max-[380px]:tracking-tight"><span className="hidden @min-[22rem]:inline">{tr("Professor editor ·")} </span>{tr("Canvis reals")}</p>
              </div>
              <CenterModeButton modeId={centerMode.id} />
            </div>
          ) : <div className="flex-1" />}

          {/* Right side: User + Logout */}
          <div className="flex shrink-0 items-center min-[380px]:gap-1 sm:gap-2 xl:gap-4">
            <TranslationMenu />
            <AccessibilityMenu />
            {/* User Info */}
            {!centerMode && <div className="flex items-center gap-2">
              <div className="w-8 h-8 bg-[var(--color-primary)] rounded-full flex items-center justify-center text-[var(--color-dark)] font-semibold">
                {user?.email?.[0].toUpperCase() || '?'}
              </div>
              <span
                className="sr-only sm:not-sr-only sm:text-sm font-[family-name:var(--font-inter)] text-[var(--color-dark)]"
                suppressHydrationWarning
              >
                {tr(displayRole)}
              </span>
            </div>}

            {/* Logout Button */}
            <form
              action="/auth/signout"
              method="post"
              onSubmit={() => {
                // Limpiar sessionStorage antes de enviar el formulario
                if (typeof window !== 'undefined') {
                  sessionStorage.clear();
                }
              }}
            >
              <button
                type="submit"
                className="flex items-center gap-2 px-2 sm:px-3 py-2 text-sm font-medium text-[var(--color-gray)] hover:text-[var(--color-dark)] transition-colors font-[family-name:var(--font-inter)]"
              >
                <LogOut className="w-4 h-4" />
                <span className="sr-only sm:not-sr-only">{tr("Sortir")}</span>
              </button>
            </form>
          </div>
        </div>
      </header>
    </>
  );
}
