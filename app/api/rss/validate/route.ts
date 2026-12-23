import { getActiveProfile } from '@/utils/supabase/active-profile';
import { createClient } from '@/utils/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import Parser from 'rss-parser';
import { extractImage } from '@/lib/rss/extract-image';

const parser = new Parser({
  timeout: 10000,
  headers: {
    'User-Agent': 'Publicat/1.0 (https://publicat.cat)',
    Accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml',
  },
});

// POST /api/rss/validate - Validar feed RSS sense guardar-lo
export async function POST(request: NextRequest) {
  const supabase = await createClient(request);

  // Verificar autenticació
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  }

  // Obtenir dades de l'usuari de la BD
  const dbUser = await getActiveProfile(supabase, user.id);
  if (!dbUser) return NextResponse.json({ error: 'Cal un perfil actiu autoritzat' }, { status: 403 });

  const role = dbUser.role;

  // Verificar permisos - només editor_profe i admin_global
  if (role !== 'editor_profe' && role !== 'admin_global') {
    return NextResponse.json(
      { error: 'No tens permisos per gestionar feeds RSS' },
      { status: 403 }
    );
  }

  const body = await request.json();
  const { url } = body;

  if (!url) {
    return NextResponse.json(
      { valid: false, error: 'MISSING_URL', message: 'URL és obligatòria' },
      { status: 400 }
    );
  }

  // Validar format d'URL
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(url);
    if (!parsedUrl.protocol.startsWith('http')) {
      throw new Error('Protocol invalid');
    }
  } catch {
    return NextResponse.json(
      { valid: false, error: 'INVALID_URL', message: 'URL no vàlida' },
      { status: 400 }
    );
  }

  try {
    // Fetch i parse del feed
    const feed = await parser.parseURL(url);

    // Verificar que té ítems
    if (!feed.items || feed.items.length === 0) {
      return NextResponse.json(
        { valid: false, error: 'EMPTY_FEED', message: 'El feed no conté cap ítem' },
        { status: 400 }
      );
    }

    // Generar preview dels 3 primers ítems
    const preview = feed.items.slice(0, 3).map(item => ({
      title: item.title || 'Sense títol',
      description: item.contentSnippet?.substring(0, 200) || item.content?.substring(0, 200) || null,
      link: item.link || null,
      pub_date: item.pubDate ? new Date(item.pubDate).toISOString() : null,
      image_url: extractImage(item),
    }));

    return NextResponse.json({
      valid: true,
      feed_title: feed.title || 'Feed sense títol',
      item_count: feed.items.length,
      preview,
    });
  } catch (error) {
    console.error('Error parsing RSS feed:', error);

    // Determinar tipus d'error
    const details = error instanceof Error ? error.message : '';
    const fields = typeof error === 'object' && error !== null ? error : {};
    const code = 'code' in fields ? fields.code : undefined;
    const statusCode = 'statusCode' in fields ? fields.statusCode : undefined;
    let errorType = 'UNKNOWN_ERROR';
    let message = 'Error desconegut al processar el feed';

    if (details.includes('timeout') || code === 'ETIMEDOUT') {
      errorType = 'TIMEOUT';
      message = 'El feed no ha respost a temps (màxim 10 segons)';
    } else if (details.includes('ENOTFOUND') || details.includes('ECONNREFUSED')) {
      errorType = 'NOT_FOUND';
      message = 'No s\'ha pogut connectar amb el servidor del feed';
    } else if (details.includes('Non-whitespace before first tag') ||
               details.includes('Unexpected close tag') ||
               details.includes('not well-formed')) {
      errorType = 'INVALID_FORMAT';
      message = 'El contingut no és un feed RSS/Atom vàlid';
    } else if (statusCode === 404 || details.includes('404')) {
      errorType = 'NOT_FOUND';
      message = 'Feed no trobat (404)';
    } else if (statusCode === 403 || details.includes('403')) {
      errorType = 'FORBIDDEN';
      message = 'Accés denegat al feed (403)';
    }

    return NextResponse.json(
      { valid: false, error: errorType, message },
      { status: 400 }
    );
  }
}
