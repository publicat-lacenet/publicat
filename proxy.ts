import { getWorkProfile } from '@/utils/supabase/active-profile';
import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { createServerClient, type CookieOptions } from '@supabase/ssr';

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          request.cookies.set({ name, value, ...options });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({ name, value, ...options });
        },
        remove(name: string, options: CookieOptions) {
          request.cookies.set({ name, value: '', ...options });
          response = NextResponse.next({
            request: {
              headers: request.headers,
            },
          });
          response.cookies.set({ name, value: '', ...options });
        },
      },
    }
  );

  const path = request.nextUrl.pathname;
  if (path === '/pantalla/landing' || path === '/pantalla/landing/') return response;

  const { data: { user } } = await supabase.auth.getUser();
  const profile = user && await getWorkProfile(supabase, user.id);
  function redirectTo(destination: string) {
    const redirect = NextResponse.redirect(new URL(destination, request.url));
    for (const cookie of response.cookies.getAll()) redirect.cookies.set(cookie);
    return redirect;
  }

  if (!profile) return redirectTo('/login');

  if ('blocked' in profile) return redirectTo('/mode-centre');
  const { role } = profile;
  const adminOnly = path.startsWith('/admin');
  const editorsOnly = ['/pantalla/config', '/rss', '/usuaris'].some(prefix => path.startsWith(prefix));
  if ((adminOnly && role !== 'admin_global') ||
      (editorsOnly && role !== 'admin_global' && role !== 'editor_profe')) {
    return redirectTo('/dashboard');
  }

  if (role === 'display' && !['/dashboard', '/pantalla', '/perfil'].includes(path)) {
    return redirectTo('/pantalla');
  }

  return response;
}

export const config = {
  matcher: [
    '/admin/:path*',
    '/dashboard/:path*',
    '/visor/:path*',
    '/contingut/:path*',
    '/llistes/:path*',
    '/zoom/:path*',
    '/recursos/:path*',
    '/rss/:path*',
    '/usuaris/:path*',
    '/perfil/:path*',
    '/pantalla/:path*'
  ],
};
