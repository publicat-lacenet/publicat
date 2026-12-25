import { activateOwnInvitation } from '@/lib/auth/activate'
import { authOrigin } from '@/lib/auth/request-origin'
import { createServerClient, type CookieOptions } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'

export async function GET(request: Request) {
    const { searchParams } = new URL(request.url)
    const origin = authOrigin(request)
    const code = searchParams.get('code')
    const token_hash = searchParams.get('token_hash')
    const type = searchParams.get('type')

    const next = type === 'recovery' || searchParams.get('next') === '/reset-password/confirm'
        ? '/reset-password/confirm' : '/dashboard'

    if (type === 'invite' && token_hash) {
        const confirm = new URL('/auth/confirm', origin)
        confirm.searchParams.set('token_hash', token_hash)
        confirm.searchParams.set('type', 'invite')
        return NextResponse.redirect(confirm)
    }

    // Si es recuperación de contraseña, procesar el token y redirigir
    if (type === 'recovery' && token_hash) {
        const cookieStore = await cookies()
        const supabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            {
                cookies: {
                    get(name: string) {
                        return cookieStore.get(name)?.value
                    },
                    set(name: string, value: string, options: CookieOptions) {
                        cookieStore.set({ name, value, ...options })
                    },
                    remove(name: string, options: CookieOptions) {
                        cookieStore.delete({ name, ...options })
                    },
                },
            }
        )
        
        const { error } = await supabase.auth.verifyOtp({
            token_hash,
            type: 'recovery',
        })

        if (!error) {
            return NextResponse.redirect(`${origin}${next}`)
        }
    }

    if (code) {
        const cookieStore = await cookies()
        const supabase = createServerClient(
            process.env.NEXT_PUBLIC_SUPABASE_URL!,
            process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
            {
                cookies: {
                    get(name: string) {
                        return cookieStore.get(name)?.value
                    },
                    set(name: string, value: string, options: CookieOptions) {
                        cookieStore.set({ name, value, ...options })
                    },
                    remove(name: string, options: CookieOptions) {
                        cookieStore.delete({ name, ...options })
                    },
                },
            }
        )
        const { error, data } = await supabase.auth.exchangeCodeForSession(code)
        if (!error && data.user) {
            if (next === '/dashboard' && !(await activateOwnInvitation(supabase))) {
                return NextResponse.redirect(new URL('/auth/auth-code-error', origin))
            }
            return NextResponse.redirect(`${origin}${next}`)
        }
    }

    // return the user to an error page with instructions
    return NextResponse.redirect(`${origin}/auth/auth-code-error`)
}
