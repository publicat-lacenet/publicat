import { redirect } from 'next/navigation'
import CenterModeButton from '@/app/components/layout/CenterModeButton'
import { getWorkProfile } from '@/utils/supabase/active-profile'
import { createClient } from '@/utils/supabase/server'

export default async function CenterModePage() {
  const client = await createClient()
  const { data: { user } } = await client.auth.getUser()
  if (!user) redirect('/login')
  const profile = await getWorkProfile(client, user.id)
  if (!profile) redirect('/login')
  if (!('blocked' in profile)) redirect('/dashboard')
  return (
    <main className="mx-auto mt-20 max-w-lg space-y-4 rounded-xl border bg-white p-8">
      <h1 className="text-xl font-semibold">El mode centre s’ha aturat</h1>
      <p>Han passat dues hores o el centre ja no està actiu. Per continuar, torna a l’administració i tria un centre.</p>
      <CenterModeButton modeId={profile.mode_id} />
    </main>
  )
}
