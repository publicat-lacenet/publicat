"use client";

import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password-policy";
import { createClient } from "@/utils/supabase/client";
import { useState, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { XCircle, PartyPopper } from 'lucide-react';
import PublicPage from "@/app/components/layout/PublicPage";
import { usePublicMessages } from "@/app/components/layout/PublicMessages";
import type { PublicMessages } from "@/lib/i18n/ca";
import Link from "next/link";

function ConfirmInviteContent() {
  const t = usePublicMessages();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<keyof PublicMessages | null>(null);

  const supabase = createClient();
  const router = useRouter();
  const searchParams = useSearchParams();

  // Verificar si hay un token de invitación
  const token_hash = searchParams.get('token_hash');
  const type = searchParams.get('type');
  const tokenError = !token_hash || type !== 'invite';

  const handleSetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("mismatch");
      return;
    }

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError("tooShort");
      return;
    }

    setLoading(true);

    // Verificar el token y actualizar la contraseña
    const { error: verifyError } = await supabase.auth.verifyOtp({
      token_hash: token_hash!,
      type: 'invite',
    });

    if (verifyError) {
      setError("inviteError");
      setLoading(false);
      return;
    }

    // Actualizar la contraseña del usuario invitado
    const { error: updateError, data: userData } = await supabase.auth.updateUser({
      password: password,
    });

    if (updateError) {
      setError("saveError");
      setLoading(false);
    } else {
      // Actualizar onboarding_status a 'active'
      if (userData.user) {
        await supabase
          .from('users')
          .update({ onboarding_status: 'active' })
          .eq('id', userData.user.id);
      }

      router.push("/dashboard");
      router.refresh();
    }
  };

  if (tokenError) {
    return (
      <div className="flex-1 flex items-center justify-center p-6">
        <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full text-center space-y-4">
          <div className="mx-auto w-16 h-16 bg-red-100 rounded-full flex items-center justify-center">
            <XCircle className="w-8 h-8 text-red-500" />
          </div>
          <h2 className="text-xl font-bold text-[#111827]">{t.invalid}</h2>
          <p className="text-[#4B5563]">
            {t.invalidBody}
          </p>
          <Link
            href="/login"
            className="inline-block rounded-full bg-[#16AFAA] px-6 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[#11948F] transition-colors"
          >
            {t.goLogin}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <main className="flex-1 flex items-center justify-center p-6">
      <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <div className="mx-auto w-16 h-16 bg-[#16AFAA]/10 rounded-full flex items-center justify-center mb-4">
            <PartyPopper className="w-8 h-8 text-[var(--color-secondary)]" />
          </div>
          <h1 className="text-2xl font-bold text-[#111827]">{t.welcome}</h1>
          <p className="text-sm text-[#4B5563]">
            {t.createIntro}
          </p>
        </div>

        {error && (
          <div className="bg-[#F91248]/10 border border-[#F91248]/20 rounded-lg p-3 text-sm text-[#F91248]">
            {t[error]}
          </div>
        )}

        <form onSubmit={handleSetPassword} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-[#111827] mb-1">
              {t.password}
            </label>
            <input
              id="password"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16AFAA] text-[#111827]"
            />
            <p className="mt-1 text-xs text-[#6B7280]">
              {t.minimum}
            </p>
          </div>

          <div>
            <label htmlFor="confirmPassword" className="block text-sm font-medium text-[#111827] mb-1">
              {t.confirm}
            </label>
            <input
              id="confirmPassword"
              type="password"
              autoComplete="new-password"
              placeholder="••••••••"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={MIN_PASSWORD_LENGTH}
              className="w-full px-4 py-2 border border-[#E5E7EB] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#16AFAA] text-[#111827]"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-full bg-[#F91248] px-6 py-3 text-sm font-semibold text-white shadow-md hover:bg-[#d70f3d] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? t.creating : t.create}
          </button>
        </form>

        <div className="pt-4 border-t border-[#E5E7EB] text-center">
          <p className="text-xs text-[#6B7280]">
            {t.terms}
          </p>
        </div>
      </div>
    </main>
  );
}

export default function ConfirmInvitePage() {
  return <PublicPage><Invite /></PublicPage>;
}

function Invite() {
  const t = usePublicMessages();
  return (
    <Suspense fallback={
      <div className="flex-1 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#F91248] mx-auto"></div>
          <p className="mt-4 text-[#6B7280]">{t.loading}</p>
        </div>
      </div>
    }>
      <ConfirmInviteContent />
    </Suspense>
  );
}
