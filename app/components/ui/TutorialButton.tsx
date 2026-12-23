import { useTranslation } from '@/app/components/layout/useTranslation'
import { CirclePlay } from 'lucide-react';

export default function TutorialButton({ section }: { section: string }) {
  const tr = useTranslation()
  return (
    <a
      href={`/api/tutorials/${encodeURIComponent(section)}`}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={tr("Vídeo tutorial (s’obre en una pestanya nova)")}
      className="inline-flex items-center gap-2 rounded-lg border border-teal-700 bg-white px-4 py-2 text-sm font-medium text-teal-800 transition-colors hover:bg-teal-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
    >
      <CirclePlay size={18} aria-hidden="true" />
      {tr("Vídeo tutorial")}
    </a>
  );
}
