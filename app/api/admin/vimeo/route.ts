import { NextResponse } from 'next/server';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/utils/supabase/server';
import { getActiveProfile } from '@/utils/supabase/active-profile';
import { vimeoDeletionEnabled } from '@/lib/vimeo/deletion';
import { deletionCredentialPresent } from '@/lib/vimeo/credentials.mjs';

export async function GET() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: 'No autoritzat' }, { status: 401 });
  const profile = await getActiveProfile(supabase, user.id);
  if (profile?.role !== 'admin_global') {
    return NextResponse.json({ error: 'Accés denegat' }, { status: 403 });
  }

  const enabled = vimeoDeletionEnabled();
  const configured = await deletionCredentialPresent();
  const admin = createAdminClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!);
  const stale = new Date(Date.now() - 15 * 60 * 1000).toISOString();
  const count = (state: string) => admin.from('media_cleanup_jobs')
    .select('id', { count: 'exact', head: true }).eq('resource_type', 'vimeo_video')
    .eq('status', 'pending').eq('vimeo_state', state);
  const [ready, blocked, interrupted] = await Promise.all([
    count('ready'), count('blocked'), count('processing').lt('updated_at', stale),
  ]);
  const available = [ready, blocked, interrupted].every(r => !r.error && r.count !== null);
  return NextResponse.json({ enabled, configured, ready: available ? ready.count : null,
    review: available ? (blocked.count ?? 0) + (interrupted.count ?? 0) : null },
    { headers: { 'Cache-Control': 'private, no-store' } });
}
