'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useEffect, useState } from 'react';
import AdminLayout from '@/app/components/layout/AdminLayout';
import PageHeader from '@/app/components/ui/PageHeader';
import AdminTabs from '@/app/components/ui/AdminTabs';
import ZonesTab from './tabs/ZonesTab';
import CentresTab from './tabs/CentresTab';
import UsersTab from './tabs/UsersTab';
import { School, Users, MapPin, BarChart3, LibraryBig } from 'lucide-react';
import CategoriesTab from './tabs/CategoriesTab';
import StatisticsTab from './tabs/StatisticsTab';

const tabs = [
  { id: 'centres', label: 'Centres', icon: School },
  { id: 'usuaris', label: 'Usuaris', icon: Users },
  { id: 'zones', label: 'Zones', icon: MapPin },
  { id: 'recursos', label: 'Recursos', icon: LibraryBig },
  { id: 'estadistiques', label: 'Estadístiques', icon: BarChart3 },
];

type VimeoStatus = { enabled: boolean; configured: boolean; ready: number | null; review: number | null };

export default function AdminPage() {
  const tr = useTranslation()
  const [vimeo, setVimeo] = useState<VimeoStatus | null | undefined>();
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/admin/vimeo', { signal: controller.signal, cache: 'no-store' })
      .then(async response => {
        if (!response.ok) throw new Error();
        setVimeo(await response.json());
      })
      .catch(() => { if (!controller.signal.aborted) setVimeo(null); });
    return () => controller.abort();
  }, []);
  const [activeTab, setActiveTab] = useState('centres');

  return (
    <AdminLayout>
      <PageHeader
        title={tr("Administració")}
        description={tr("Gestió global i seguiment de l’activitat dels centres")}
      />

      {vimeo && ((vimeo.review ?? 0) > 0 || (vimeo.enabled && (!vimeo.configured || vimeo.review === null))) && (
        <div role="alert" className="mb-4 rounded-lg bg-amber-50 p-4 text-amber-950">
          {(vimeo.review ?? 0) > 0 && <p>{tr("Hi ha")} {vimeo.review} {tr("baixes de Vimeo que cal revisar abans de tornar-ho a provar.")}</p>}
          {vimeo.enabled && !vimeo.configured && <p>{tr("Falta configurar la credencial independent de Vimeo.")}</p>}
          {vimeo.enabled && vimeo.review === null && <p>{tr("La cua de Vimeo no està disponible.")}</p>}
          <button type="button" className="underline" onClick={() => setActiveTab('estadistiques')}>{tr("Veure estadístiques i incidències")}</button>
        </div>
      )}
      <AdminTabs
        tabs={tabs}
        activeTab={activeTab}
        onChange={setActiveTab}
      />

      <div>
        {activeTab === 'centres' && <CentresTab />}
        {activeTab === 'usuaris' && <UsersTab />}
        {activeTab === 'zones' && <ZonesTab />}
        {activeTab === 'recursos' && <CategoriesTab />}
        {activeTab === 'estadistiques' && (
          <>
          <StatisticsTab showVimeo={false} />
          <section className="rounded-xl bg-white p-6 shadow-sm space-y-3">
            <h2 className="text-lg font-semibold">{tr("Baixes noves de Vimeo")}</h2>
            {vimeo === undefined ? <p>{tr("Carregant…")}</p> : vimeo === null ? (
              <p role="alert">{tr("No s’ha pogut consultar la configuració de Vimeo.")}</p>
            ) : (
              <>
                <p>{tr("Eliminació automàtica")} {vimeo.enabled ? tr("activada") : tr("desactivada")}</p>
                <p>{tr("Credencial independent ·")} {vimeo.configured ? tr("detectada") : tr("no detectada")}</p>
                {vimeo.review === null ? (
                  <p>{tr("Recomptes no disponibles. Comprova que la migració de la cua nova estigui aplicada.")}</p>
                ) : (
                  <>
                    <p>{tr("En espera ·")} {vimeo.ready}</p>
                    <p>{tr("Revisió manual ·")} {vimeo.review}</p>
                  </>
                )}
                <p className="text-sm text-gray-600">
                  {tr("S’exclouen els casos històrics i els enllaços externs. Si hi ha baixes bloquejades o interrompudes, revisa els permisos, les referències i l’estat a Vimeo.")}
                </p>
              </>
            )}
          </section>
          </>
        )}
      </div>
    </AdminLayout>
  );
}
