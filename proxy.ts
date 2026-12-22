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

  const { data: { user } } = await supabase.auth.getUser();

  // Protegir rutas que requereixen autenticació
  const protectedPaths = ['/admin', '/dashboard', '/visor', '/contingut', '/llistes', '/zoom', '/recursos', '/rss', '/usuaris', '/perfil'];
  const isProtectedPath = protectedPaths.some(path => request.nextUrl.pathname.startsWith(path));

  if (isProtectedPath && !user) {
    return NextResponse.redirect(new URL('/login', request.url));
  }

  if (user && (request.nextUrl.pathname.startsWith('/zoom') || request.nextUrl.pathname.startsWith('/recursos'))) {
    const { data: profile } = await supabase
      .from('users')
      .select('role, is_active')
      .eq('id', user.id)
      .single();
    if (!profile?.is_active || !['admin_global', 'editor_profe', 'editor_alumne'].includes(profile.role)) {
      return NextResponse.redirect(new URL(profile?.role === 'display' ? '/pantalla' : '/login', request.url));
    }
    const editing = /^\/zoom\/(nova|[^/]+\/editar)\/?$/.test(request.nextUrl.pathname);
    if (editing && profile.role !== 'admin_global') {
      return NextResponse.redirect(new URL('/zoom', request.url));
    }
  }

  // Protegir ruta /admin - només admin_global (si role està present en metadata)
  if (request.nextUrl.pathname.startsWith('/admin') && user) {
    const role = (user.user_metadata as { role?: string })?.role;
    if (role && role !== 'admin_global') {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
  }

  // Protegir ruta /pantalla - display + editors poden previsualitzar
  if (request.nextUrl.pathname.startsWith('/pantalla') && user) {
    const role = (user.user_metadata as { role?: string })?.role;

    // /pantalla/config - només editors
    if (request.nextUrl.pathname.startsWith('/pantalla/config')) {
      if (role && !['editor_profe', 'admin_global'].includes(role)) {
        return NextResponse.redirect(new URL('/dashboard', request.url));
      }
    }
    // /pantalla - display + editors poden previsualitzar
    else if (role && !['display', 'editor_profe', 'admin_global'].includes(role)) {
      return NextResponse.redirect(new URL('/dashboard', request.url));
    }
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
