'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import { X, CheckCircle, XCircle, MessageSquareWarning, User, Clock, Play, Megaphone, Video, MapPin } from 'lucide-react';
import { extractVimeoId } from '@/lib/vimeo/utils';
import { useEffect, useRef } from 'react';
import Player from '@vimeo/player';
import { useVideoPlay } from '@/hooks/useVideoPlay';
import { formatDistanceToNow } from 'date-fns';
import { ca } from 'date-fns/locale';

interface Video {
  id: string;
  title: string;
  description: string | null;
  type: 'content' | 'announcement';
  status?: string;
  vimeo_url: string;
  vimeo_hash?: string | null;
  duration_seconds: number | null;
  created_at: string;
  centers?: {
    id?: string;
    name: string;
    zones?: {
      name: string;
    } | null;
  };
  video_tags?: Array<{
    tags: {
      id: string;
      name: string;
    };
  }>;
  video_hashtags?: Array<{
    hashtags: {
      id: string;
      name: string;
    };
  }>;
  uploaded_by?: {
    full_name: string | null;
  };
}

interface VideoPreviewModalProps {
  video: Video | null;
  isOpen: boolean;
  onClose: () => void;
  onApprove?: (videoId: string) => void;
  onReject?: (videoId: string) => void;
  onRequestRevision?: (videoId: string) => void;
  showModerationActions?: boolean;
}

function PreviewPlayer({ video, vimeoId }: { video: Video; vimeoId: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const { onPlay, reset } = useVideoPlay(video.status === 'published' && video.type === 'content' ? video.id : undefined, false);
  useEffect(() => {
    if (!frame.current) return;
    const player = new Player(frame.current);
    player.on('play', onPlay);
    player.on('ended', reset);
    return () => {
      player.off('play', onPlay);
      player.off('ended', reset);
    };
  }, [onPlay, reset]);
  return <iframe ref={frame}
    src={`https://player.vimeo.com/video/${vimeoId}${video.vimeo_hash ? `?h=${video.vimeo_hash}&` : '?'}autoplay=0`}
    className="absolute inset-0 w-full h-full border-0"
    allow="autoplay; fullscreen; picture-in-picture" allowFullScreen title={video.title}
  />;
}

export default function VideoPreviewModal({
  video,
  isOpen,
  onClose,
  onApprove,
  onReject,
  onRequestRevision,
  showModerationActions = false,
}: VideoPreviewModalProps) {
  const tr = useTranslation()
  if (!isOpen || !video) return null;

  const vimeoId = extractVimeoId(video.vimeo_url);
  const tags = video.video_tags?.map(vt => vt.tags).filter(Boolean) || [];
  const hashtags = video.video_hashtags?.map(vh => vh.hashtags).filter(Boolean) || [];

  const handleApprove = () => {
    if (onApprove) {
      onApprove(video.id);
      onClose();
    }
  };

  const handleReject = () => {
    if (onReject) {
      const confirmed = confirm('Segur que vols rebutjar i eliminar aquest vídeo definitivament? Aquesta acció no es pot desfer.');
      if (confirmed) {
        onReject(video.id);
        onClose();
      }
    }
  };

  const handleRequestRevision = () => {
    if (onRequestRevision) {
      onRequestRevision(video.id);
      onClose();
    }
  };

  const formatDuration = (seconds: number | null) => {
    if (!seconds) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <>
      {/* Overlay */}
      <div
        className="fixed inset-0 bg-black/60 z-40 backdrop-blur-sm"
        onClick={onClose}
      />

      {/* Modal */}
      <div className="fixed inset-0 z-50 flex items-center justify-center p-4 pointer-events-none">
        <div className="bg-white rounded-xl max-w-5xl w-full max-h-[90vh] overflow-y-auto shadow-2xl pointer-events-auto">
          {/* Header */}
          <div className="sticky top-0 bg-white border-b px-6 py-4 flex justify-between items-center z-10">
            <div className="flex items-center gap-2">
              <Play className="w-6 h-6 text-[var(--color-secondary)]" />
              <h2 className="text-2xl font-bold text-[var(--color-dark)]">{tr("Previsualització de vídeo")}</h2>
              {video.status === 'pending_approval' && (
                <span className="px-3 py-1 bg-yellow-500 text-white rounded-full text-sm font-semibold inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> {tr("Pendent d'aprovació")}
                </span>
              )}
            </div>
            <button
              onClick={onClose}
              className="p-2 hover:bg-gray-100 rounded-full transition-colors"
            >
              <X className="w-6 h-6" />
            </button>
          </div>

          {/* Video Player */}
          <div className="relative w-full bg-black" style={{ paddingBottom: '56.25%' }}>
            {vimeoId && <PreviewPlayer key={video.id} video={video} vimeoId={vimeoId} />}
          </div>

          {/* Content */}
          <div className="p-6 space-y-4">
            {/* Title */}
            <h3 className="text-2xl font-semibold text-[var(--color-dark)]">{video.title}</h3>

            {/* Metadata */}
            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-600">
              {video.uploaded_by && (
                <div className="flex items-center gap-1">
                  <User className="w-4 h-4" />
                  <span>{video.uploaded_by.full_name || tr("Desconegut")}</span>
                </div>
              )}
              <div className="flex items-center gap-1">
                <Clock className="w-4 h-4" />
                <span>{formatDistanceToNow(new Date(video.created_at), { addSuffix: true, locale: ca })}</span>
              </div>
              {video.duration_seconds && (
                <span className="px-2 py-1 bg-gray-100 rounded text-xs font-semibold inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5" /> {formatDuration(video.duration_seconds)}
                </span>
              )}
              <span className={`px-2 py-1 rounded text-xs font-semibold ${
                video.type === 'announcement'
                  ? 'bg-[var(--color-accent)] text-white'
                  : 'bg-[var(--color-secondary)] text-white'
              }`}>
                {video.type === 'announcement' ? <><Megaphone className="w-3.5 h-3.5 inline" /> {tr("Anunci")}</> : <><Video className="w-3.5 h-3.5 inline" /> {tr("Contingut")}</>}
              </span>
            </div>

            {/* Center and Zone */}
            {video.centers && (
              <div className="text-sm text-gray-600 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" /> {video.centers.name} · {video.centers.zones?.name || tr("Zona desconeguda")}
              </div>
            )}

            {/* Description */}
            {video.description && (
              <div>
                <h4 className="font-medium mb-2 text-[var(--color-dark)]">{tr("Descripció:")}</h4>
                <p className="text-gray-700 whitespace-pre-wrap">{video.description}</p>
              </div>
            )}

            {/* Tags */}
            {tags.length > 0 && (
              <div>
                <h4 className="font-medium mb-2 text-[var(--color-dark)]">{tr("Etiquetes globals:")}</h4>
                <div className="flex flex-wrap gap-2">
                  {tags.map(tag => (
                    <span
                      key={tag.id}
                      className="px-3 py-1 bg-blue-100 text-blue-700 rounded-full text-sm font-medium"
                    >
                      {tag.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Hashtags */}
            {hashtags.length > 0 && (
              <div>
                <h4 className="font-medium mb-2 text-[var(--color-dark)]">{tr("Hashtags:")}</h4>
                <div className="flex flex-wrap gap-2">
                  {hashtags.map(hashtag => (
                    <span
                      key={hashtag.id}
                      className="text-sm text-[var(--color-secondary)] font-medium"
                    >
                      {hashtag.name}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Moderation Actions (només si showModerationActions és true) */}
            {showModerationActions && onApprove && onReject && (
              <div className="flex gap-3 pt-4 border-t flex-wrap">
                <button
                  onClick={handleApprove}
                  className="flex-1 px-4 py-3 bg-green-600 hover:bg-green-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                >
                  <CheckCircle className="w-5 h-5" />
                  {tr("Aprovar")}
                </button>
                {onRequestRevision && (
                  <button
                    onClick={handleRequestRevision}
                    className="flex-1 px-4 py-3 bg-orange-500 hover:bg-orange-600 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                  >
                    <MessageSquareWarning className="w-5 h-5" />
                    {tr("Demanar revisió")}
                  </button>
                )}
                <button
                  onClick={handleReject}
                  className="px-4 py-3 bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium transition-colors flex items-center justify-center gap-2"
                >
                  <XCircle className="w-5 h-5" />
                  {tr("Eliminar")}
                </button>
              </div>
            )}

            {/* Close Button */}
            <button
              onClick={onClose}
              className="w-full px-4 py-3 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-lg font-medium transition-colors"
            >
              {tr("Tancar")}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}
