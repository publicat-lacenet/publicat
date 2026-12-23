'use client';

import { bindContext } from './center-mode';
import type { CenterMode } from './active-profile';
import { createContext, useContext, useEffect, useMemo, useState, useCallback, useRef, ReactNode } from 'react';
import type { User } from '@supabase/supabase-js';
import { createClient } from './client';

export type UserRole = 'admin_global' | 'editor_profe' | 'editor_alumne' | 'display';

interface AuthContextType {
  user: User | null;
  role: UserRole | undefined;
  centerId: string | undefined;
  centerMode?: CenterMode;
  loading: boolean;
  error: string | null;
  refreshAuth: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [centerId, setCenterId] = useState<string>();
  const [centerMode, setCenterMode] = useState<CenterMode>();
  const [role, setRole] = useState<UserRole>();
  const supabase = useMemo(() => createClient(), []);
  const current = useRef<AbortController | null>(null);

  const clearProfile = useCallback(() => {
    setCenterMode(undefined);
    setUser(null);
    setRole(undefined);
    setCenterId(undefined);
  }, []);

  const fetchUserData = useCallback(async () => {
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    const timeout = setTimeout(() => controller.abort(), 10000);
    try {
      setError(null);
      const response = await fetch('/api/auth/me', {
        credentials: 'include', cache: 'no-store', signal: controller.signal,
      });
      if (!response.ok) throw new Error('Perfil no disponible');
      const { user: account, centerMode: mode, blockedMode } = await response.json();
      if (current.current !== controller) return;
      if (blockedMode && window.location.pathname !== '/mode-centre') {
        window.location.replace('/mode-centre');
        return;
      }
      if (!account) {
        clearProfile();
        return;
      }

      // El servidor retorna el rol i el centre de public.users.
      const resolvedRole = account.user_metadata?.role;
      let center = account.user_metadata?.center_id;
      if (!center && resolvedRole === 'admin_global') {
        const { data } = await supabase.from('centers')
          .select('id').ilike('name', '%lacenet%').eq('is_active', true)
          .limit(1).abortSignal(controller.signal).maybeSingle();
        center = data?.id;
      }
      if (current.current !== controller) return;
      controller.signal.throwIfAborted();
      if (!bindContext(account.id, mode?.id)) return;
      setCenterMode(mode ?? undefined);
      setUser(account);
      setRole(resolvedRole);
      setCenterId(center || undefined);
    } catch {
      if (current.current !== controller) return;
      clearProfile();
      setError(controller.signal.aborted ? 'Temps d’espera esgotat.' : 'No s’ha pogut verificar el perfil.');
    } finally {
      clearTimeout(timeout);
      if (current.current === controller) setLoading(false);
    }
  }, [clearProfile, supabase]);

  useEffect(() => {
    const initialFetch = setTimeout(fetchUserData, 0);
    const { data: listener } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_OUT' || event === 'SIGNED_IN') {
        clearTimeout(initialFetch);
        current.current?.abort();
        current.current = null;
        clearProfile();
        setLoading(event === 'SIGNED_IN');
      }
      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') {
        void fetchUserData();
      }
    });
    return () => {
      current.current?.abort();
      current.current = null;
      clearTimeout(initialFetch);
      listener.subscription.unsubscribe();
    };
  }, [clearProfile, supabase, fetchUserData]);

  useEffect(() => {
    function changed(event: StorageEvent) {
      if (event.key === 'publicat.contextChanged') window.location.reload();
    }
    function resume(event: PageTransitionEvent) {
      if (event.persisted) window.location.reload();
    }
    window.addEventListener('storage', changed);
    window.addEventListener('pageshow', resume);
    const timer = centerMode && setTimeout(() => window.location.replace('/mode-centre'),
      Math.max(0, Date.parse(centerMode.expiresAt) - Date.now() + 500));
    return () => {
      clearTimeout(timer);
      window.removeEventListener('storage', changed);
      window.removeEventListener('pageshow', resume);
    };
  }, [centerMode]);

  const value = useMemo(() => ({
    centerMode,
    user,
    role,
    centerId,
    loading,
    error,
    refreshAuth: fetchUserData,
  }), [centerMode, user, role, centerId, loading, error, fetchUserData]);

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
