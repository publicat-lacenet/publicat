'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import { useEffect, useState } from 'react';

interface Hashtag {
  id: string;
  name: string;
}

interface HashtagFilterSelectorProps {
  centerId: string | null;
  selectedHashtagIds: string[];
  onChange: (hashtagIds: string[]) => void;
}

export default function HashtagFilterSelector({ centerId, selectedHashtagIds, onChange }: HashtagFilterSelectorProps) {
  const tr = useTranslation()
  const [result, setResult] = useState<{ centerId: string; hashtags: Hashtag[] } | null>(null);
  const hashtags = result && result.centerId === centerId ? result.hashtags : [];
  const loading = centerId !== null && result?.centerId !== centerId;

  useEffect(() => {
    if (!centerId) return;
    const controller = new AbortController();

    (async () => {
      let items: Hashtag[] = [];
      try {
        const res = await fetch(`/api/hashtags?centerId=${centerId}`, { signal: controller.signal });
        if (res.ok) {
          const data = await res.json();
          items = data.hashtags || [];
        }
      } catch (err) {
        if (!controller.signal.aborted) console.error('Error carregant hashtags:', err);
      } finally {
        if (!controller.signal.aborted) setResult({ centerId, hashtags: items });
      }
    })();
    return () => controller.abort();
  }, [centerId]);

  const toggleHashtag = (hashtagId: string) => {
    if (selectedHashtagIds.includes(hashtagId)) {
      onChange(selectedHashtagIds.filter(id => id !== hashtagId));
    } else {
      onChange([...selectedHashtagIds, hashtagId]);
    }
  };

  if (loading) {
    return <div className="text-sm text-gray-500">{tr("Carregant hashtags...")}</div>;
  }

  if (!centerId) {
    return <div className="text-sm text-gray-400">{tr("Selecciona un centre primer")}</div>;
  }

  if (hashtags.length === 0) {
    return <div className="text-sm text-gray-400">{tr("No hi ha hashtags al centre")}</div>;
  }

  return (
    <div className="flex flex-wrap gap-2">
      {hashtags.map((hashtag) => (
        <button
          key={hashtag.id}
          type="button"
          className={`px-2 py-0.5 rounded-md text-xs font-medium transition-colors duration-150
            ${selectedHashtagIds.includes(hashtag.id)
              ? 'bg-[#16AFAA] text-white border border-[#16AFAA]'
              : 'bg-[#F3F4F6] text-[#374151] border border-[#D1D5DB] hover:bg-gray-200'}
          `}
          onClick={() => toggleHashtag(hashtag.id)}
          aria-pressed={selectedHashtagIds.includes(hashtag.id)}
        >
          #{hashtag.name}
        </button>
      ))}
    </div>
  );
}
