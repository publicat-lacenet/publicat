import { getWorkProfile } from '@/utils/supabase/active-profile';
import { NextResponse } from 'next/server';
import { createClient } from '@/utils/supabase/server';

export async function GET() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  const headers = { 'Cache-Control': 'private, no-store' };
  if (error || !user) return NextResponse.json({ user: null }, { headers });

  const profile = await getWorkProfile(supabase, user.id);
  if (!profile) return NextResponse.json({ user: null }, { status: 403, headers });

  if ('blocked' in profile) return NextResponse.json({ user: null, blockedMode: profile.mode_id }, { headers });

  return NextResponse.json({
    centerMode: profile.mode ?? null,
    user: {
      id: user.id,
      email: user.email,
      user_metadata: { ...user.user_metadata, role: profile.role, center_id: profile.center_id },
    },
  }, { headers });
}
