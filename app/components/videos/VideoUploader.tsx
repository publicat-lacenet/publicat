'use client';

import { useTranslation } from '@/app/components/layout/useTranslation'
import { apiFetch } from '@/utils/supabase/center-mode'
import { uploadMediaType, videoFileAccept } from '@/lib/vimeo/upload-format'
import { useState, useRef } from 'react';
import * as tus from 'tus-js-client';

interface VideoUploaderProps {
  onUploadComplete: (vimeoUrl: string, metadata: VimeoMetadata, file: File | null) => void;
  onError: (error: string) => void;
  onStatusChange?: (status: 'idle' | 'uploading' | 'processing' | 'complete') => void;
}

export interface VimeoMetadata {
  video_id: string;
  vimeo_hash: string | null;
  thumbnail_url: string;
  duration: number;
}

export default function VideoUploader({ onUploadComplete, onError, onStatusChange }: VideoUploaderProps) {
  const tr = useTranslation()
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState<'idle' | 'uploading' | 'processing' | 'complete'>('idle');
  const [fileName, setFileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const uploadRef = useRef<tus.Upload | null>(null);
  const fileRef = useRef<File | null>(null);
  const checkingFile = useRef(false);
  
  // Notificar canvis d'estat
  const updateStatus = (newStatus: typeof status) => {
    setStatus(newStatus);
    onStatusChange?.(newStatus);
  };
  
  const handleFileSelect = async (file: File) => {
    if (!file || checkingFile.current) return;
    
    // Validar mida
    const maxSize = 2 * 1024 * 1024 * 1024; // 2GB
    if (file.size > maxSize) {
      onError('El fitxer supera els 2GB');
      return;
    }

    checkingFile.current = true;
    let mediaType: string | null;
    try {
      mediaType = await uploadMediaType(file);
    } catch {
      onError(tr("No s’ha pogut llegir el fitxer. Torna’l a seleccionar."));
      return;
    } finally {
      checkingFile.current = false;
    }
    if (!fileInputRef.current) return;
    if (!mediaType) {
      onError(tr("Format no reconegut. Tria un vídeo MP4, MOV, AVI, MKV o WebM."));
      return;
    }
    
    setFileName(file.name);
    fileRef.current = file;
    updateStatus('uploading');
    setProgress(0);
    
    try {
      // 1. Obtenir ticket d'upload de Vimeo
      const ticketRes = await apiFetch('/api/vimeo/upload/ticket', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          file_size: file.size,
          file_name: file.name,
        }),
      });
      
      if (!ticketRes.ok) {
        const error = await ticketRes.json();
        throw new Error(error.error || 'Error creant upload ticket');
      }
      
      const { upload_link, video_id, status_proof } = await ticketRes.json();
      if (!status_proof) throw new Error('No s’ha rebut el tiquet de consulta');
      
      // 2. Pujar fitxer amb Tus
      const upload = new tus.Upload(file, {
        endpoint: upload_link,
        uploadUrl: upload_link,
        chunkSize: 10 * 1024 * 1024, // 10MB chunks
        retryDelays: [0, 1000, 3000, 5000],
        metadata: {
          filename: file.name,
          filetype: mediaType,
        },
        onError: () => {
          onError('Error pujant el vídeo. Si us plau, torna-ho a intentar.');
          updateStatus('idle');
        },
        onProgress: (bytesUploaded, bytesTotal) => {
          const percentage = Math.round((bytesUploaded / bytesTotal) * 100);
          setProgress(percentage);
        },
        onSuccess: async () => {
          updateStatus('processing');
          
          // 3. Polling per esperar que Vimeo processi el vídeo
          await pollVideoStatus(video_id, status_proof);
        },
      });
      
      uploadRef.current = upload;
      upload.start();
      
    } catch (error: unknown) {
      onError(error instanceof Error ? error.message : 'Error inesperat');
      updateStatus('idle');
    }
  };
  
  const pollVideoStatus = async (videoId: string, proof: string) => {
    const maxAttempts = 60; // 5 minuts màxim
    let attempts = 0;
    
    const poll = async (): Promise<void> => {
      if (attempts >= maxAttempts) {
        onError('Timeout: el vídeo està trigant massa a processar-se');
        updateStatus('idle');
        return;
      }
      
      try {
        const res = await fetch(`/api/vimeo/status/${videoId}`, {
          headers: { 'X-Vimeo-Upload': proof }, cache: 'no-store', redirect: 'error',
        });
        if (res.status === 401 || res.status === 403) {
          onError('No es pot consultar la pujada. Comprova la sessió abans de tornar-ho a provar.');
          updateStatus('idle');
          return;
        }
        const data = await res.json();
        if (data.transcode_status === 'error' || data.status === 'transcoding_error') {
          onError(tr("Vimeo no ha pogut processar el vídeo. Prova de convertir-lo a MP4 amb H.264."));
          updateStatus('idle');
          return;
        }
        
        
        // Esperar que el vídeo sigui playable I tingui thumbnail real (no placeholder)
        if (data.is_playable && data.has_real_thumbnail) {
          // Vídeo llest amb thumbnail real!
          const vimeoUrl = data.link;
          const metadata: VimeoMetadata = {
            video_id: videoId,
            vimeo_hash: data.vimeo_hash,
            thumbnail_url: data.thumbnail,
            duration: data.duration,
          };
          

          // IMPORTANT: Cridem onUploadComplete ABANS de canviar l'estat local
          // perquè el pare pugui rebre les dades correctament
          onUploadComplete(vimeoUrl, metadata, fileRef.current);

          updateStatus('complete');

        } else {
          // Encara processant, retry en 5 segons
          attempts++;
          setTimeout(poll, 5000);
        }
        
      } catch {
        attempts++;
        setTimeout(poll, 5000);
      }
    };
    
    poll();
  };
  
  const handleCancel = () => {
    if (uploadRef.current) {
      uploadRef.current.abort();
      uploadRef.current = null;
    }
    updateStatus('idle');
    setProgress(0);
  };
  
  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) handleFileSelect(file);
  };
  
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
  };
  
  return (
    <div className="space-y-4">
      {status === 'idle' ? (
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center cursor-pointer hover:border-secondary transition-colors"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={videoFileAccept}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void handleFileSelect(file);
            }}
            className="hidden"
          />
          <div className="text-gray-600">
            <svg className="mx-auto h-12 w-12 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
            </svg>
            <p className="mt-2 text-sm font-medium">{tr("Arrossega un vídeo aquí o fes clic per seleccionar")}</p>
            <p className="mt-1 text-xs text-gray-500">{tr("MP4, MOV, AVI, MKV o WebM (màx. 2GB)")}</p>
          </div>
        </div>
      ) : (
        <div className="border border-gray-300 rounded-lg p-6 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-sm font-medium text-gray-700 truncate max-w-[70%]">{fileName}</span>
            {status === 'uploading' && (
              <button
                onClick={handleCancel}
                className="text-sm text-red-600 hover:text-red-800 font-medium"
              >
                {tr("Cancel·lar")}
              </button>
            )}
          </div>
          
          {status === 'uploading' && (
            <>
              <div className="w-full bg-gray-200 rounded-full h-2">
                <div
                  className="bg-secondary h-2 rounded-full transition-all duration-300"
                  style={{ width: `${progress}%` }}
                />
              </div>
              <p className="text-sm text-gray-600 text-center">{progress}{tr("% pujat")}</p>
            </>
          )}
          
          {status === 'processing' && (
            <div className="text-center">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-secondary mx-auto mb-2"></div>
              <p className="text-sm text-gray-600">{tr("Processant vídeo a Vimeo...")}</p>
              <p className="text-xs text-gray-500 mt-1">{tr("Això pot trigar uns minuts")}</p>
            </div>
          )}
          
          {status === 'complete' && (
            <div className="text-center text-green-600">
              <svg className="mx-auto h-12 w-12" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              <p className="mt-2 text-sm font-medium">{tr("Vídeo pujat correctament!")}</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
