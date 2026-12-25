import { getActiveProfile } from '@/utils/supabase/active-profile';
import { createClient } from '@/utils/supabase/server';
import { NextRequest, NextResponse } from 'next/server';
import { readPublicFeed, FeedError } from '@/lib/rss/read-public-feed';
import { extractImage } from '@/lib/rss/extract-image';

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

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Petició RSS no vàlida' }, { status: 400 });
  }
  const { url } = body;

  if (typeof url !== 'string' || !url.trim()) {
    return NextResponse.json(
      { valid: false, error: 'MISSING_URL', message: 'URL és obligatòria' },
      { status: 400 }
    );
  }

  try {
    // Fetch i parse del feed
    const feed = await readPublicFeed(url.trim());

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
    const failure = error instanceof FeedError ? error : new FeedError('INVALID_FORMAT', 'El canal no és vàlid.');
    return NextResponse.json(
      { valid: false, error: failure.code, message: failure.message },
      { status: 400 }
    );
  }
}
