import { useCallback, useEffect, useRef, useState } from 'react';
import { Video } from '@/app/components/videos/VideoCard';

interface FilterState {
  search: string;
  centerId: string | null;
  zoneId: string | null;
  type: 'all' | 'content' | 'announcement';
  status?: 'all' | 'published' | 'pending';
  tagIds: string[];
  hashtagIds: string[];
  includeShared: boolean;
}

interface UseVideosOptions {
  filters: FilterState;
  page: number;
  limit: number;
  enabled?: boolean;
}

export function useVideos(options: UseVideosOptions) {
  const [videos, setVideos] = useState<Video[]>([]);
  const [loading, setLoading] = useState(true);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  
  // Serializar filtros para comparación estable
  const filtersKey = JSON.stringify(options.filters);
  const requestRef = useRef<AbortController | null>(null);

  const fetchVideos = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        page: options.page.toString(),
        limit: options.limit.toString(),
      });

      const filters = options.filters;
      if (filters.centerId) {
        params.append('centerId', filters.centerId);
      }
      if (filters.zoneId) {
        params.append('zoneId', filters.zoneId);
      }
      if (filters.type !== 'all') {
        params.append('type', filters.type);
      }
      if (filters.status && filters.status !== 'all') {
        params.append('status', filters.status);
      }
      if (filters.tagIds.length > 0) {
        params.append('tagIds', filters.tagIds.join(','));
      }
      if (filters.hashtagIds.length > 0) {
        params.append('hashtagIds', filters.hashtagIds.join(','));
      }
      if (filters.includeShared) {
        params.append('includeShared', 'true');
      }
      if (filters.search) {
        params.append('search', filters.search);
      }

      const res = await fetch(`/api/videos?${params}`, { signal: controller.signal });
      const data = await res.json();
      if (controller.signal.aborted) return;

      if (res.ok) {
        setVideos(data.videos);
        setTotal(data.total);
      } else {
        setError(data.error || 'Error carregant vídeos');
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      setError('Error de connexió');
      console.error('Error fetching videos:', err);
    } finally {
      if (requestRef.current === controller) {
        setLoading(false);
        requestRef.current = null;
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtersKey, options.page, options.limit]);

  useEffect(() => {
    if (options.enabled === false) return;
    const timer = setTimeout(fetchVideos, 0);
    return () => {
      clearTimeout(timer);
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [options.enabled, fetchVideos]);

  return {
    videos,
    loading,
    error,
    total,
    totalPages: Math.ceil(total / options.limit),
    refetch: fetchVideos,
  };
}
