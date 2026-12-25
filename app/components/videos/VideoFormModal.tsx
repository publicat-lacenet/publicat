'use client';

import { useLanguage } from '@/app/components/layout/LanguageProvider'
import { useTranslation } from '@/app/components/layout/useTranslation'
import { apiFetch } from '@/utils/supabase/center-mode'
import { useState, useCallback, useRef } from 'react';
import VideoUploader, { VimeoMetadata as UploadMetadata } from './VideoUploader';
import TagSelector from './TagSelector';
import HashtagInput from './HashtagInput';
import { useAuth } from '@/utils/supabase/useAuth';
import { parseHashtagInput, formatHashtagsForInput } from '@/lib/hashtags';
import { MessageSquareWarning } from 'lucide-react';
import {
  formatRetentionDate,
  getEndOfSchoolYearDeleteOn,
  getMadridToday,
  VideoRetentionPolicy,
} from '@/lib/video-retention';

interface VimeoMetadata {
  vimeo_id?: string;
  vimeo_hash?: string | null;
  title?: string;
  duration?: number;
  thumbnail_url?: string;
}

interface VideoData {
  id: string;
  title: string;
  description: string | null;
  type: 'content' | 'announcement';
  vimeo_url: string;
  vimeo_id?: string | null;
  vimeo_hash?: string | null;
  is_shared_with_other_centers: boolean;
  status?: string;
  rejection_comment?: string | null;
  retention_policy: VideoRetentionPolicy;
  delete_on: string | null;
  video_tags?: Array<{ tags: { id: string; name: string } }>;
  video_hashtags?: Array<{ hashtags: { id: string; name: string } }>;
}

interface VideoFormModalProps {
  expirationEnabled: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  editVideo?: VideoData | null;
}

export default function VideoFormModal({ isOpen, ...props }: VideoFormModalProps) {
  if (!isOpen) return null;
  return <VideoForm key={props.editVideo?.id ?? 'new'} {...props} />;
}

function VideoForm({ onClose, onSuccess, editVideo = null, expirationEnabled }: Omit<VideoFormModalProps, 'isOpen'>) {
  const language = useLanguage()
  const tr = useTranslation()
  const { role } = useAuth();
  const [submitting, setSubmitting] = useState(false);
  const isEditMode = !!editVideo;
  // Mode revisió: alumne editant el seu propi vídeo en needs_revision
  const isRevisionMode = isEditMode && editVideo?.status === 'needs_revision' && role === 'editor_alumne';

  const [uploadStatus, setUploadStatus] = useState<'idle' | 'uploading' | 'processing' | 'complete'>('idle');
  const [hasNewVideo, setHasNewVideo] = useState(false); // Si l'alumne ha pujat un vídeo nou

  // Form state
  const [vimeoUrl, setVimeoUrl] = useState(editVideo?.vimeo_url ?? '');
  const [isVimeoValid, setIsVimeoValid] = useState(isEditMode);
  const [vimeoMetadata, setVimeoMetadata] = useState<VimeoMetadata | null>(null);

  const [title, setTitle] = useState(editVideo?.title ?? '');
  const [description, setDescription] = useState(editVideo?.description ?? '');
  const [type, setType] = useState<'content' | 'announcement'>(editVideo?.type ?? 'content');
  const [tagIds, setTagIds] = useState(() => editVideo?.video_tags?.map(({ tags }) => tags.id) ?? []);
  const [hashtags, setHashtags] = useState(() =>
    formatHashtagsForInput(editVideo?.video_hashtags?.map(({ hashtags }) => hashtags.name) ?? [])
  );
  const [isShared, setIsShared] = useState(editVideo?.is_shared_with_other_centers ?? false);
  const [retentionPolicy, setRetentionPolicy] =
    useState<VideoRetentionPolicy>(editVideo ? editVideo.retention_policy || 'indefinite' : 'end_of_school_year');
  const [customDeleteOn, setCustomDeleteOn] = useState(
    editVideo?.retention_policy === 'custom_date' ? editVideo.delete_on ?? '' : ''
  );
  const uploadedFileRef = useRef<File | null>(null);
  const [savingFrames, setSavingFrames] = useState(false);

  const canShare = role === 'editor_profe' || role === 'admin_global';

  const handleUploadComplete = useCallback((uploadedUrl: string, metadata: UploadMetadata, file: File | null) => {
    uploadedFileRef.current = file;
    setVimeoUrl(uploadedUrl);
    setIsVimeoValid(true);
    setHasNewVideo(true);
    setVimeoMetadata({
      vimeo_id: metadata.video_id,
      vimeo_hash: metadata.vimeo_hash,
      thumbnail_url: metadata.thumbnail_url,
      duration: metadata.duration,
      title: title || 'Vídeo sense títol',
    });
  }, [title]);

  const handleUploadError = useCallback((error: string) => {
    alert(`Error: ${error}`);
  }, []);

  const handleStatusChange = useCallback((status: 'idle' | 'uploading' | 'processing' | 'complete') => {
    setUploadStatus(status);
  }, []);

  const saveAnnouncementFrames = async (videoId: string) => {
    // El tipus definitiu es coneix en desar: mai extreure ni pujar captures de contingut.
    const file = uploadedFileRef.current;
    if (type !== 'announcement' || !hasNewVideo || !file || !vimeoMetadata?.vimeo_id) return;
    setSavingFrames(true);
    try {
      const { extractFrames } = await import('@/lib/display/frameExtractor');
      const blobs = await extractFrames(file, 3);
      if (!blobs.length) throw new Error('No s’han pogut extreure captures del fitxer');
      const form = new FormData();
      form.set('vimeo_id', vimeoMetadata.vimeo_id);
      blobs.forEach((blob, index) => form.append('frames', blob, 'frame_' + index + '.jpg'));
      const res = await apiFetch('/api/videos/' + videoId + '/frames', {
        method: 'POST', body: form, signal: AbortSignal.timeout(65000),
      });
      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'No s’han pogut desar les captures');
      }
    } catch (error) {
      alert('L’anunci s’ha desat, però les captures no: ' +
        (error instanceof Error ? error.message : 'Error de connexió') +
        '. En mode Diapositives es mostrarà la miniatura.');
    } finally {
      setSavingFrames(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!title) {
      alert('Si us plau, introdueix un títol');
      return;
    }

    if (tagIds.length === 0) {
      alert('Si us plau, selecciona almenys una etiqueta');
      return;
    }

    if (!isEditMode && !vimeoUrl) {
      alert('Si us plau, introdueix una URL de Vimeo o puja un fitxer');
      return;
    }

    if (!isEditMode && !isVimeoValid) {
      alert('Si us plau, espera que el vídeo es processi completament');
      return;
    }

    if (retentionPolicy === 'custom_date' && !customDeleteOn) {
      alert('Si us plau, selecciona fins a quina data vols conservar el vídeo');
      return;
    }

    setSubmitting(true);

    try {
      const processedHashtags = parseHashtagInput(hashtags)
        .map(h => '#' + h)
        .join(', ');

      // ---- MODE REVISIÓ: enviar correcció ----
      if (isRevisionMode) {
        const payload: Record<string, unknown> = {
          action: 'submit_revision',
          title,
          description: description || null,
          type,
          tag_ids: tagIds,
          hashtag_names: processedHashtags,
          retention_policy: retentionPolicy,
          delete_on:
            retentionPolicy === 'custom_date' ? customDeleteOn : null,
        };

        // Incloure dades del nou vídeo si l'alumne ha pujat un de nou
        if (hasNewVideo && vimeoMetadata?.vimeo_id && vimeoMetadata.vimeo_id !== editVideo?.vimeo_id) {
          payload.vimeo_url = vimeoUrl;
          payload.vimeo_id = vimeoMetadata.vimeo_id;
          payload.vimeo_hash = vimeoMetadata.vimeo_hash ?? null;
          payload.thumbnail_url = vimeoMetadata.thumbnail_url ?? null;
          payload.duration_seconds = vimeoMetadata.duration ?? null;
          payload.frames_urls = [];
        }

        const res = await apiFetch(`/api/videos/${editVideo!.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });

        const data = await res.json();

        if (res.ok) {
          await saveAnnouncementFrames(editVideo!.id);
          alert('Correcció enviada correctament. El professor la revisarà aviat.');
          resetForm();
          onSuccess();
          onClose();
        } else {
          alert(`Error: ${data.error || 'No s\'ha pogut enviar la correcció'}`);
        }
        return;
      }

      // ---- MODE EDICIÓ NORMAL ----
      const payload: Record<string, unknown> = {
        title,
        description: description || null,
        type,
        tag_ids: tagIds,
        hashtag_names: processedHashtags,
        is_shared_with_other_centers: isShared,
        retention_policy: retentionPolicy,
        delete_on:
          retentionPolicy === 'custom_date' ? customDeleteOn : null,
      };

      if (!isEditMode) {
        payload.vimeo_url = vimeoUrl;
        payload.vimeo_hash = vimeoMetadata?.vimeo_hash;
        payload.thumbnail_url = vimeoMetadata?.thumbnail_url;
        payload.duration_seconds = vimeoMetadata?.duration;
        payload.frames_urls = [];
      }

      const url = isEditMode ? `/api/videos/${editVideo!.id}` : '/api/videos';
      const method = isEditMode ? 'PATCH' : 'POST';

      const res = await apiFetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (res.ok) {
        await saveAnnouncementFrames(isEditMode ? editVideo!.id : data.video.id);
        alert(isEditMode ? 'Vídeo actualitzat correctament!' : 'Vídeo pujat correctament!');
        resetForm();
        onSuccess();
        onClose();
      } else {
        const errorMsg = data.error || (isEditMode ? 'No s\'ha pogut actualitzar el vídeo' : 'No s\'ha pogut crear el vídeo');
        alert(`Error: ${errorMsg}`);
      }
    } catch {
      alert('Error de connexió');
    } finally {
      setSubmitting(false);
    }
  };

  const resetForm = () => {
    setVimeoUrl('');
    setIsVimeoValid(false);
    setVimeoMetadata(null);
    setTitle('');
    setDescription('');
    setType('content');
    setTagIds([]);
    setHashtags('');
    setIsShared(false);
    setRetentionPolicy('end_of_school_year');
    setCustomDeleteOn('');
    uploadedFileRef.current = null;
    setHasNewVideo(false);
    setUploadStatus('idle');
  };

  const handleClose = () => {
    if (!submitting) {
      resetForm();
      onClose();
    }
  };

  const modalTitle = isRevisionMode ? 'Corregir vídeo' : isEditMode ? 'Editar Vídeo' : 'Pujar Vídeo';
  const endOfSchoolYearDeleteOn = getEndOfSchoolYearDeleteOn();
  const today = getMadridToday();
  const submitLabel = savingFrames ? 'Desant captures de l’anunci...' : isRevisionMode
    ? (submitting ? 'Enviant...' : 'Enviar per revisió')
    : isEditMode
      ? (submitting ? 'Actualitzant...' : 'Actualitzar Vídeo')
      : (submitting ? 'Pujant...' : 'Pujar Vídeo');

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 bg-white border-b border-gray-200 px-6 py-4 flex items-center justify-between">
          <h2 className="text-2xl font-bold text-gray-900">
            {tr(modalTitle)}
          </h2>
          <button
            onClick={handleClose}
            disabled={submitting}
            className="text-gray-400 hover:text-gray-600 disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">

          {/* Comentari del professor (mode revisió) */}
          {isRevisionMode && editVideo?.rejection_comment && (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-sm font-semibold text-red-700 mb-2 flex items-center gap-2">
                <MessageSquareWarning className="w-4 h-4" />
                {tr("Comentari del professor:")}
              </p>
              <p className="text-sm text-red-800 leading-relaxed whitespace-pre-wrap">
                {editVideo.rejection_comment}
              </p>
            </div>
          )}

          {/* Secció del vídeo */}
          {!isEditMode ? (
            <div className="space-y-4">
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("Selecciona el vídeo a pujar")}
              </label>
              <VideoUploader
                onUploadComplete={handleUploadComplete}
                onError={handleUploadError}
                onStatusChange={handleStatusChange}
              />
              {(uploadStatus === 'uploading' || uploadStatus === 'processing') && (
                <div className="mt-2 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <p className="text-sm text-amber-800">
                    {uploadStatus === 'uploading' && tr("Pujant vídeo a Vimeo...")}
                    {uploadStatus === 'processing' && tr("Processant vídeo... El botó s'activarà quan finalitzi el processament.")}
                  </p>
                </div>
              )}
              {vimeoUrl && isVimeoValid && (
                <div className="mt-2 p-3 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-green-700">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-sm font-medium">{tr("Vídeo llest per publicar")}</span>
                </div>
              )}
            </div>
          ) : isRevisionMode ? (
            /* Mode revisió: mostrar uploader opcional per substituir el vídeo */
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  {tr("Substituir el vídeo")} <span className="text-gray-400 font-normal">{tr("(opcional)")}</span>
                </label>
                <p className="text-xs text-gray-500 mb-2">
                  {tr("Si el problema és el contingut visual, pots pujar un vídeo nou. Si no, simplement corregeix les metadades a continuació.")}
                </p>
                <VideoUploader
                  onUploadComplete={handleUploadComplete}
                  onError={handleUploadError}
                  onStatusChange={handleStatusChange}
                />
              </div>
              {(uploadStatus === 'uploading' || uploadStatus === 'processing') && (
                <div className="p-3 bg-amber-50 border border-amber-200 rounded-lg">
                  <p className="text-sm text-amber-800">
                    {uploadStatus === 'uploading' && tr("Pujant vídeo nou a Vimeo...")}
                    {uploadStatus === 'processing' && tr("Processant vídeo nou...")}
                  </p>
                </div>
              )}
              {hasNewVideo && vimeoUrl && isVimeoValid && (
                <div className="p-3 bg-green-50 border border-green-200 rounded-lg flex items-center gap-2 text-green-700">
                  <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-sm font-medium">{tr("En enviar la correcció substituiràs el vídeo. Si PUBLI*CAT verifica la pujada i l’original ja no s’utilitza, també en demanarà l’eliminació a Vimeo.")}</span>
                </div>
              )}
              {!hasNewVideo && (
                <div className="px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg">
                  <p className="text-xs text-gray-500">
                    {tr("Vídeo actual:")} <span className="font-medium text-gray-700">{editVideo?.vimeo_url}</span>
                  </p>
                </div>
              )}
            </div>
          ) : (
            /* Mode edició normal: URL del vídeo de lectura */
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                {tr("URL de Vimeo")}
              </label>
              <div className="px-4 py-2 bg-gray-50 border border-gray-300 rounded-lg text-gray-600">
                {vimeoUrl}
              </div>
              <p className="text-xs text-gray-500 mt-1">
                {tr("La URL del vídeo no es pot modificar")}
              </p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {tr("Títol *")}
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={tr("Títol del vídeo")}
              required
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {tr("Descripció (opcional)")}
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={tr("Descripció del contingut...")}
              rows={3}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500 resize-none"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              {tr("Tipus *")}
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value as 'content' | 'announcement')}
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:border-blue-500"
            >
              <option value="content">{tr("Contingut")}</option>
              <option value="announcement">{tr("Anunci")}</option>
            </select>
          </div>

          <TagSelector selectedTagIds={tagIds} onChange={setTagIds} />

          <HashtagInput value={hashtags} onChange={setHashtags} />

          <fieldset className="space-y-3">
            <legend className="text-sm font-semibold text-gray-900">
              {tr("Quant de temps vols conservar aquest vídeo?")}
            </legend>
            <p className="text-xs text-gray-600">
              {expirationEnabled
                ? tr("La data escollida és l’últim dia de reproducció. L’endemà el vídeo deixarà de ser visible, encara que sigui en una llista.")
                : tr("La neteja automàtica està en pausa. La data de conservació es desarà igualment.")}
            </p>

            <label
              className={`block rounded-lg border p-4 cursor-pointer transition-colors ${
                retentionPolicy === 'end_of_school_year'
                  ? 'border-[#16AFAA] bg-[#16AFAA]/5'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <span className="flex items-start gap-3">
                <input
                  type="radio"
                  name="retentionPolicy"
                  value="end_of_school_year"
                  checked={retentionPolicy === 'end_of_school_year'}
                  onChange={() => setRetentionPolicy('end_of_school_year')}
                  className="mt-1 h-4 w-4 text-[#16AFAA] focus:ring-[#16AFAA]"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-900">
                    {tr("Conservar fins al 31 de juliol")}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-gray-600">
                    {tr("Últim dia de reproducció")}{' · '}
                    {formatRetentionDate(endOfSchoolYearDeleteOn, language)}.
                  </span>
                </span>
              </span>
            </label>

            <label
              className={`block rounded-lg border p-4 cursor-pointer transition-colors ${
                retentionPolicy === 'indefinite'
                  ? 'border-[#16AFAA] bg-[#16AFAA]/5'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <span className="flex items-start gap-3">
                <input
                  type="radio"
                  name="retentionPolicy"
                  value="indefinite"
                  checked={retentionPolicy === 'indefinite'}
                  onChange={() => setRetentionPolicy('indefinite')}
                  className="mt-1 h-4 w-4 text-[#16AFAA] focus:ring-[#16AFAA]"
                />
                <span>
                  <span className="block text-sm font-medium text-gray-900">
                    {tr("Conservar sense límit de temps")}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-gray-600">
                    {tr("El vídeo continuarà disponible fins que l'eliminis manualment.")}
                  </span>
                </span>
              </span>
            </label>

            <label
              className={`block rounded-lg border p-4 cursor-pointer transition-colors ${
                retentionPolicy === 'custom_date'
                  ? 'border-[#16AFAA] bg-[#16AFAA]/5'
                  : 'border-gray-200 hover:border-gray-300'
              }`}
            >
              <span className="flex items-start gap-3">
                <input
                  type="radio"
                  name="retentionPolicy"
                  value="custom_date"
                  checked={retentionPolicy === 'custom_date'}
                  onChange={() => setRetentionPolicy('custom_date')}
                  className="mt-1 h-4 w-4 text-[#16AFAA] focus:ring-[#16AFAA]"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-medium text-gray-900">
                    {tr("Conservar fins a una data concreta")}
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-gray-600">
                    {tr("Selecciona l’últim dia de reproducció.")}
                  </span>
                </span>
              </span>

              {retentionPolicy === 'custom_date' && (
                <input
                  type="date"
                  value={customDeleteOn}
                  min={today}
                  required
                  onChange={(event) => setCustomDeleteOn(event.target.value)}
                  onClick={(event) => event.stopPropagation()}
                  className="mt-3 w-full rounded-lg border border-gray-300 bg-white px-4 py-2 text-sm focus:border-[#16AFAA] focus:outline-none"
                  aria-label={tr("Data límit de conservació")}
                />
              )}
            </label>
          </fieldset>

          {canShare && !isRevisionMode && (
            <div className="flex items-center gap-2 p-3 bg-blue-50 rounded-lg">
              <input
                type="checkbox"
                id="isShared"
                checked={isShared}
                onChange={(e) => setIsShared(e.target.checked)}
                className="w-4 h-4 text-blue-600 border-gray-300 rounded focus:ring-blue-500"
              />
              <label htmlFor="isShared" className="text-sm text-gray-700 cursor-pointer">
                {tr("Compartir amb altres centres")}
              </label>
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-4 border-t border-gray-200">
            <button
              type="button"
              onClick={handleClose}
              disabled={submitting}
              className="px-6 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              {tr("Cancel·lar")}
            </button>
            <button
              type="submit"
              disabled={
                submitting ||
                !title ||
                tagIds.length === 0 ||
                (!isEditMode && (uploadStatus === 'uploading' || uploadStatus === 'processing')) ||
                (isRevisionMode && (uploadStatus === 'uploading' || uploadStatus === 'processing'))
              }
              className={`px-6 py-2 text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed ${
                isRevisionMode
                  ? 'bg-orange-500 hover:bg-orange-600'
                  : 'bg-blue-600 hover:bg-blue-700'
              }`}
            >
              {tr(submitLabel)}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
