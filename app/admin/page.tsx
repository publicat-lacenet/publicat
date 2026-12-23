'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useState } from 'react';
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

export default function AdminPage() {
  const tr = useTranslation()
  const [activeTab, setActiveTab] = useState('centres');

  return (
    <AdminLayout>
      <PageHeader
        title={tr("Administració")}
        description={tr("Gestió global i seguiment de l’activitat dels centres")}
      />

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
        {activeTab === 'estadistiques' && <StatisticsTab />}
      </div>
    </AdminLayout>
  );
}
