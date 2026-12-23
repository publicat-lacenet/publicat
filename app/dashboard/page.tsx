import { getActiveProfile } from '@/utils/supabase/active-profile';
import { redirect } from 'next/navigation';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';

export default async function DashboardPage() {
  const cookieStore = await cookies();
  
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return cookieStore.get(name)?.value;
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    redirect('/login');
  }

  // Obtenir el perfil de l'usuari per saber el seu rol
  const profile = await getActiveProfile(supabase, user.id);

  if (!profile) redirect('/login');

  // Redirigir segons el rol
  if (profile.role === 'display') {
    redirect('/pantalla');
  }

  // Tots els altres rols van a Contingut
  redirect('/contingut');
}
