import { getActiveProfile } from '@/utils/supabase/active-profile';
import { NextRequest, NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { vimeoDeletionEnabled } from '@/lib/vimeo/deletion';
import { issueUploadProof } from '@/lib/vimeo/upload-status';

export async function POST(request: NextRequest) {
  const supabase = await createClient(request);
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
      { error: 'No tens permisos per pujar vídeos' },
      { status: 403 }
    );
  }

  const registerUpload = vimeoDeletionEnabled();
  if (registerUpload && !profile.center_id) {
    return NextResponse.json({ error: 'Cal un centre per registrar la pujada' }, { status: 403 });
  }
  if (!process.env.VIMEO_ACCESS_TOKEN) {
    return NextResponse.json(
      { error: 'La integració amb Vimeo no està configurada' },
      { status: 500 }
    );
  }
  
  try {
    const { file_size, file_name } = await request.json();
    
    if (!Number.isSafeInteger(file_size) || file_size <= 0) {
      return NextResponse.json(
        { error: 'Mida de fitxer invàlida' },
        { status: 400 }
      );
    }
    
    const MAX_SIZE = Number(process.env.MAX_VIDEO_SIZE_MB || '2048') * 1024 * 1024;
    if (!Number.isSafeInteger(MAX_SIZE) || MAX_SIZE <= 0) {
      return NextResponse.json({ error: 'Límit de pujada no vàlid' }, { status: 500 });
    }
    if (file_size > MAX_SIZE) {
      return NextResponse.json(
        { error: `El fitxer supera la mida màxima de ${MAX_SIZE / 1024 / 1024}MB` },
        { status: 400 }
      );
    }
    
    // Crear ticket d'upload a Vimeo
    const response = await fetch('https://api.vimeo.com/me/videos', {
      method: 'POST',
      redirect: 'error',
      headers: {
        'Authorization': `Bearer ${process.env.VIMEO_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
        'Accept': 'application/vnd.vimeo.*+json;version=3.4',
      },
      body: JSON.stringify({
        upload: {
          approach: 'tus',
          size: file_size,
        },
        name: file_name || 'Vídeo sense títol',
        description: 'Pujat des de Publicat',
        privacy: {
          view: 'unlisted', // Ocult per defecte
          embed: 'public',
        },
      }),
    });
    
    if (!response.ok) {
      console.error('Error Vimeo API creating upload ticket:', response.status);
      return NextResponse.json(
        { error: 'Error creant upload ticket a Vimeo' },
        { status: response.status }
      );
    }
    
    const data = await response.json();
    const id = typeof data.uri === 'string' && /^\/videos\/([1-9]\d{0,18})$/.exec(data.uri)?.[1];
    if (!id || !data.upload?.upload_link) {
      return NextResponse.json({ error: 'Tiquet de Vimeo invàlid' }, { status: 502 });
    }

    // Només es registra l'identificador retornat per Vimeo, mai un valor del navegador.
    // Sense acreditació no lliurem l'enllaç Tus al navegador.
    if (registerUpload) {
      try {
        const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
          process.env.SUPABASE_SERVICE_ROLE_KEY!);
        const { error } = await admin.from('vimeo_uploads').insert({
          vimeo_id: id, uploader_id: user.id, center_id: profile.center_id,
        });
        if (error) throw error;
      } catch {
        console.error('[Vimeo] No s’ha pogut registrar la pujada');
        return NextResponse.json({ error: 'No s’ha pogut registrar la pujada. Torna-ho a provar.' }, { status: 503 });
      }
    }
    
    return NextResponse.json({
      upload_link: data.upload.upload_link,
      video_uri: data.uri,
      video_id: id,
      status_proof: issueUploadProof(id, user.id, profile.center_id),
    }, { headers: { 'Cache-Control': 'private, no-store' } });
    
  } catch {
    console.error('[Vimeo] No s’ha pogut obtenir el tiquet de pujada');
    return NextResponse.json(
      { error: 'Error de servidor' },
      { status: 500 }
    );
  }
}
