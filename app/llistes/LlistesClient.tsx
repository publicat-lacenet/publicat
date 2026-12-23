'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useState } from 'react';
import AdminLayout from '@/app/components/layout/AdminLayout';
import Breadcrumb from '@/app/components/ui/Breadcrumb';
import PageHeader from '@/app/components/ui/PageHeader';
import PlaylistList from '@/app/components/playlists/PlaylistList';
import PlaylistFormModal from '@/app/components/playlists/PlaylistFormModal';
import TutorialButton from '@/app/components/ui/TutorialButton';
import { useAuth, type UserRole } from '@/utils/supabase/useAuth';

export default function LlistesClient({ tutorialRole }: { tutorialRole: UserRole | null }) {
  const tr = useTranslation()
  const { role } = useAuth();
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);

  const showTutorial = tutorialRole !== null && tutorialRole === role;
  const canCreatePlaylist = role === 'editor_profe' || role === 'admin_global';

  const handlePlaylistCreated = () => {
    setShowCreateModal(false);
    setRefreshKey(prev => prev + 1);
  };

  return (
    <AdminLayout>
      <Breadcrumb items={['Llistes']} />

      <PageHeader
        title={tr("Llistes de Reproducció")}
        description={tr("Organitza els teus vídeos en una llista permanent, llistes per dia de la setmana i llistes amb calendari")}
        stackActions
        action={
          canCreatePlaylist || showTutorial ? (
            <div className="flex flex-wrap items-center gap-3 lg:justify-end">
              {showTutorial && <TutorialButton section="llistes" />}
              {canCreatePlaylist && (
                <button
                  onClick={() => setShowCreateModal(true)}
                  className="px-4 py-2 bg-[var(--color-secondary)] hover:bg-[var(--color-primary)] text-white rounded-lg text-sm font-medium transition-colors"
                >
                  {tr("+ Nova llista amb calendari")}
                </button>
              )}
            </div>
          ) : undefined
        }
      />

      <PlaylistList
        key={refreshKey}
        onCreatePlaylist={() => setShowCreateModal(true)}
      />

      <PlaylistFormModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={handlePlaylistCreated}
      />
    </AdminLayout>
  );
}
