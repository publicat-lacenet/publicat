import { getActiveProfile } from '@/utils/supabase/active-profile';
import { createClient } from '@/utils/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { extractVimeoId } from '@/lib/vimeo';

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  const profile = await getActiveProfile(supabase, user.id);
  if (!profile || profile.role === 'display') return NextResponse.json({ error: 'Cal un perfil actiu autoritzat' }, { status: 403 });

  try {
    const { url } = await request.json();
    
    // Validar format URL
    const videoId = extractVimeoId(url);
    if (!videoId) {
      return NextResponse.json(
        { error: 'URL de Vimeo no vàlida' },
        { status: 400 }
      );
    }
    
    // Utilitzar API oEmbed de Vimeo (funciona amb vídeos públics i ocults, sense autenticació)
    const oembedUrl = `https://vimeo.com/api/oembed.json?url=https://vimeo.com/${videoId}`;
    const response = await fetch(oembedUrl);
    
    if (!response.ok) {
      if (response.status === 404) {
        return NextResponse.json(
          { error: 'Vídeo no trobat a Vimeo' },
          { status: 404 }
        );
      }
      if (response.status === 403) {
        return NextResponse.json(
          { error: 'Aquest vídeo és privat o té contrasenya. Si us plau, configura\'l com a "Públic" o "Ocult" (unlisted) a Vimeo.' },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: 'Error obtenint metadades de Vimeo' },
        { status: 500 }
      );
    }
    
    const data = await response.json();
    
    return NextResponse.json({
      videoId,
      title: data.title || '',
      thumbnail: data.thumbnail_url || '',
      duration: data.duration || 0,
      description: data.description || null,
    });
    
  } catch (error) {
    console.error('Error validating Vimeo URL:', error);
    
    return NextResponse.json(
      { error: 'Error de connexió amb Vimeo' },
      { status: 500 }
    );
  }
}
