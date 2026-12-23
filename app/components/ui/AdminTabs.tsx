'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'

interface Tab {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
}

interface AdminTabsProps {
  tabs: Tab[];
  activeTab: string;
  onChange: (tabId: string) => void;
}

export default function AdminTabs({ tabs, activeTab, onChange }: AdminTabsProps) {
  const tr = useTranslation()
  return (
    <div className="border-b border-[var(--color-border)] mb-8">
      <nav className="flex flex-wrap gap-1">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            aria-current={activeTab === tab.id ? 'page' : undefined}
            onClick={() => onChange(tab.id)}
            className={`
              flex items-center gap-2 px-2 md:px-4 lg:px-6 py-3 cursor-pointer
              font-[family-name:var(--font-montserrat)] font-medium text-base
              border-b-[3px] transition-all duration-200
              ${activeTab === tab.id
                ? 'text-[var(--color-dark)] border-[var(--color-accent)]'
                : 'text-[var(--color-gray)] border-transparent hover:text-[var(--color-secondary)]'
              }
            `}
          >
            {tab.icon && <tab.icon className="w-4 h-4" />}
            <span>{tr(tab.label)}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}
