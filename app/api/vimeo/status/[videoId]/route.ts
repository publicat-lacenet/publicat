import { isTutorialVideo } from '@/lib/tutorials';
import { getActiveProfile } from '@/utils/supabase/active-profile';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { canReadUpload } from '@/lib/vimeo/upload-status';

type VimeoPictureSize = {
  width: number;
  link: string;
};

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ videoId: string }> }
) {
  // Verificar autenticació
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'No autenticat' }, { status: 401 });
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (
    profile?.role !== 'admin_global' &&
    profile?.role !== 'editor_profe' &&
    profile?.role !== 'editor_alumne'
  ) {
    return NextResponse.json(
      { error: 'No tens permisos per consultar l\'estat de Vimeo' },
      { status: 403 }
    );
  }

  if (!process.env.VIMEO_ACCESS_TOKEN) {
    return NextResponse.json(
      { error: 'La integració amb Vimeo no està configurada' },
      { status: 500 }
    );
  }

  const { videoId } = await params;
  if (!/^[1-9]\d*$/.test(videoId) || isTutorialVideo(videoId)) {
    return NextResponse.json({ error: 'Vídeo no trobat' }, { status: 404 });
  }
  if (!canReadUpload(request.headers.get('X-Vimeo-Upload'), videoId, user.id, profile.center_id)) {
    return NextResponse.json({ error: 'El tiquet de consulta no és vàlid o ha caducat' }, { status: 403 });
  }

  try {
    const response = await fetch(`https://api.vimeo.com/videos/${videoId}`, {
      redirect: 'error',
      cache: 'no-store',
      headers: {
        'Authorization': `Bearer ${process.env.VIMEO_ACCESS_TOKEN}`,
        'Accept': 'application/vnd.vimeo.*+json;version=3.4',
      },
    });
    
    if (!response.ok) {
      return NextResponse.json(
        { error: 'Vídeo no trobat' },
        { status: 404 }
      );
    }
    
    const data = await response.json();
    if (data.uri !== '/videos/' + videoId) {
      return NextResponse.json({ error: 'No s’ha pogut confirmar la pujada' }, { status: 502 });
    }
    
    // Extreure el hash de privacitat de la URL (per vídeos unlisted)
    // Format: https://vimeo.com/123456789/abc123def
    const linkParts = data.link?.split('/') || [];
    const vimeoHash = linkParts.length > 4 ? linkParts[4] : null;
    
    // Seleccionar thumbnail de 640px o el primer disponible
    const thumbnail = data.pictures?.sizes?.find((s: VimeoPictureSize) => s.width === 640)?.link 
      || data.pictures?.sizes?.[0]?.link
      || '';
    
    // Detectar si és el thumbnail placeholder de Vimeo (conté '/video/default')
    const isPlaceholder = thumbnail.includes('/video/default') || thumbnail.includes('i.vimeocdn.com/video/default');
    const hasRealThumbnail = thumbnail && !isPlaceholder;
    
    return NextResponse.json({
      status: data.status,
      transcode_status: data.transcode?.status || 'unknown',
      is_playable: data.status === 'available',
      link: data.link,
      vimeo_hash: vimeoHash,
      thumbnail,
      has_real_thumbnail: hasRealThumbnail,
      duration: data.duration || 0,
    }, { headers: { 'Cache-Control': 'private, no-store' } });
    
  } catch {
    console.error('[Vimeo] No s’ha pogut consultar l’estat de la pujada');
    return NextResponse.json(
      { error: 'Error de servidor' },
      { status: 500 }
    );
  }
}
