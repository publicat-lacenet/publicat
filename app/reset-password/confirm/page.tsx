"use client";

import { activateOwnInvitation } from '@/lib/auth/activate'
import { isLongEnough, MIN_PASSWORD_LENGTH } from "@/lib/auth/password-policy";
import { createClient } from "@/utils/supabase/client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import PublicPage from "@/app/components/layout/PublicPage";
import { usePublicMessages } from "@/app/components/layout/PublicMessages";
import type { PublicMessages } from "@/lib/i18n/ca";

export default function ConfirmResetPasswordPage() {
  return <PublicPage><ConfirmResetPasswordForm /></PublicPage>;
}

function ConfirmResetPasswordForm() {
  const t = usePublicMessages();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<keyof PublicMessages | null>(null);

  const supabase = createClient();
  const router = useRouter();

  const handleUpdatePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (password !== confirmPassword) {
      setError("mismatch");
      return;
    }

    if (!isLongEnough(password)) {
      setError("tooShort");
      return;
    }

    setLoading(true);

    const { error } = await supabase.auth.updateUser({
      password: password,
    });

    if (error) {
      setError("saveError");
      setLoading(false);
    } else if (!(await activateOwnInvitation(supabase))) {
      setError("activationError");
      setLoading(false);
    } else {
      router.push("/pantalla");
      router.refresh();
    }
  };

  return (
    <main className="flex-1 flex items-center justify-center p-6">
      <div className="bg-white p-8 rounded-2xl shadow-xl max-w-md w-full space-y-6">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-bold text-[#111827]">{t.newPassword}</h1>
          <p className="text-sm text-[#4B5563]">
            {t.newIntro}
          </p>
        </div>

        {error && (
          <div className="bg-[#F91248]/10 border border-[#F91248]/20 rounded-lg p-3 text-sm text-[#F91248]">
            {t[error]}
          </div>
        )}

        <form onSubmit={handleUpdatePassword} className="space-y-4">
          <div>
            <label htmlFor="password" className="block text-sm font-medium text-[#111827] mb-1">
              {t.newPassword}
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
            className="w-full rounded-full bg-[#F91248] px-6 py-2.5 text-sm font-semibold text-white shadow-md hover:bg-[#d70f3d] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? t.updating : t.update}
          </button>
        </form>
      </div>
    </main>
  );
}
