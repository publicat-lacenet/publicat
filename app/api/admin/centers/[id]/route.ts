import { getActiveProfile } from '@/utils/supabase/active-profile';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const supabase = await createClient(request);

  // Verificar que l'usuari és admin_global
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (profile?.role !== 'admin_global') {
    return NextResponse.json({ error: 'Accés denegat' }, { status: 403 });
  }

  // Obtenir dades del body
  const body = await request.json();
  const { name, zone_id, is_active } = body;

  const updates: Record<string, string | boolean> = {};
  
  if (name !== undefined) {
    if (name.trim().length < 2) {
      return NextResponse.json(
        { error: 'El nom del centre ha de tenir almenys 2 caràcters' },
        { status: 400 }
      );
    }
    updates.name = name.trim();
  }
  
  if (zone_id !== undefined) {
    if (!zone_id) {
      return NextResponse.json(
        { error: 'Cal seleccionar una zona' },
        { status: 400 }
      );
    }
    updates.zone_id = zone_id;
  }
  
  if (is_active !== undefined) {
    updates.is_active = is_active;
  }

  // Actualitzar centre
  const { data: center, error } = await supabase
    .from('centers')
    .update(updates)
    .eq('id', id)
    .select(`
      *,
      zones (
        id,
        name
      )
    `)
    .single();

  if (error) {
    if (error.code === '23505') {
      return NextResponse.json(
        { error: 'Ja existeix un centre amb aquest nom' },
        { status: 409 }
      );
    }
    if (error.code === '23503') {
      return NextResponse.json(
        { error: 'La zona seleccionada no existeix' },
        { status: 400 }
      );
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!center) {
    return NextResponse.json({ error: 'Centre no trobat' }, { status: 404 });
  }

  return NextResponse.json({ center });
}
