'use client';

import LanguageProvider from './components/layout/LanguageProvider';
import { usePathname } from 'next/navigation';
import { AuthProvider } from '@/utils/supabase/AuthContext';
import { AccessibilityProvider } from './components/ui/AccessibilityPreferences';

export function Providers({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const passive = pathname === '/pantalla' || pathname === '/pantalla/landing';
  return (
    <AuthProvider>
      <AccessibilityProvider passive={passive}>
        {passive ? children : <LanguageProvider>{children}</LanguageProvider>}
      </AccessibilityProvider>
    </AuthProvider>
  );
}
