import { inviteProfile } from '@/lib/auth/invitations'
import { getActiveProfile } from '@/utils/supabase/active-profile';
import { createClient } from '@/utils/supabase/server';
import { NextResponse } from 'next/server';

// GET /api/admin/users - Llistar usuaris amb filtres
export async function GET(request: Request) {
  const supabase = await createClient();

  // Verificar que l'usuari és admin_global
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (!profile || profile.role !== 'admin_global') {
    return NextResponse.json(
      { error: 'Només admin_global pot accedir a aquesta ruta' },
      { status: 403 }
    );
  }

  // Obtenir paràmetres de query
  const { searchParams } = new URL(request.url);
  const roleFilter = searchParams.get('role');
  const centerFilter = searchParams.get('center_id');
  const statusFilter = searchParams.get('is_active');
  const searchEmail = searchParams.get('email');

  // Query base amb relacions
  let query = supabase
    .from('users')
    .select(`
      *,
      centers (
        id,
        name,
        zones (
          id,
          name
        )
      )
    `)
    .order('created_at', { ascending: false });

  // Aplicar filtres
  if (roleFilter) {
    query = query.eq('role', roleFilter);
  }

  if (centerFilter) {
    query = query.eq('center_id', centerFilter);
  }

  if (statusFilter !== null && statusFilter !== undefined) {
    const isActive = statusFilter === 'true';
    query = query.eq('is_active', isActive);
  }

  if (searchEmail) {
    query = query.ilike('email', `%${searchEmail}%`);
  }

  const { data: users, error } = await query;

  if (error) {
    console.error('Error fetching users:', error);
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ users }, { status: 200 });
}

// POST /api/admin/users - Crear usuari i enviar invitació
export async function POST(request: Request) {
  const supabase = await createClient(request);

  // Verificar que l'usuari és admin_global
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  }

  const profile = await getActiveProfile(supabase, user.id);

  if (!profile || profile.role !== 'admin_global') {
    return NextResponse.json(
      { error: 'Només admin_global pot crear usuaris' },
      { status: 403 }
    );
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return NextResponse.json({ error: 'Dades d’invitació no vàlides.' }, { status: 400 });
  }
  const { email, full_name, phone, role, center_id } = body;

  // Validació
  if (typeof email !== 'string' || !email.includes('@')) {
    return NextResponse.json(
      { error: 'Email vàlid és obligatori' },
      { status: 400 }
    );
  }

  if (!role || !['admin_global', 'editor_profe', 'editor_alumne', 'display'].includes(role)) {
    return NextResponse.json(
      { error: 'Rol vàlid és obligatori' },
      { status: 400 }
    );
  }

  // Si el rol no és admin_global, cal un center_id
  if (role !== 'admin_global' && (typeof center_id !== 'string' || !center_id)) {
    return NextResponse.json(
      { error: 'center_id és obligatori per rols no admin_global' },
      { status: 400 }
    );
  }

  try {
    return await inviteProfile({ email, full_name, role, phone, center_id: role === 'admin_global' ? null : center_id }, user.id, true)
  } catch {
    return NextResponse.json({ error: 'No s’ha pogut confirmar l’alta. Revisa el compte abans de repetir-la.' }, { status: 502 })
  }
}
