import { apiFetch } from '@/utils/supabase/center-mode'
import { useCallback, useEffect, useRef, useState } from 'react';

export interface ScheduleOverride {
  id: string;
  date: string;
  playlist_id: string;
  playlist_name: string | null;
  created_at: string;
}

interface UseScheduleOverridesOptions {
  centerId: string;
  month: Date;
}

export function useScheduleOverrides({ centerId, month }: UseScheduleOverridesOptions) {
  const [overrides, setOverrides] = useState<ScheduleOverride[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef<AbortController | null>(null);

  const monthKey = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, '0')}`;

  const fetchOverrides = useCallback(async () => {
    requestRef.current?.abort();
    const controller = new AbortController();
    requestRef.current = controller;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams({
        centerId,
        month: monthKey,
      });

      const res = await fetch(`/api/schedule-overrides?${params}`, { signal: controller.signal });
      const data = await res.json();
      if (controller.signal.aborted) return;

      if (res.ok) {
        setOverrides(data.overrides);
      } else {
        setError(data.error || 'Error carregant les programacions');
      }
    } catch {
      if (controller.signal.aborted) return;
      setError('Error de connexió');
    } finally {
      if (requestRef.current === controller) {
        setLoading(false);
        requestRef.current = null;
      }
    }
  }, [centerId, monthKey]);

  useEffect(() => {
    const timer = setTimeout(fetchOverrides, 0);
    return () => {
      clearTimeout(timer);
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [fetchOverrides]);

  const upsertDates = useCallback(async (playlistId: string, dates: string[]) => {
    const res = await apiFetch('/api/schedule-overrides', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ playlistId, dates }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Error programant les dates');
    }

    await fetchOverrides();
    return data;
  }, [fetchOverrides]);

  const deleteDates = useCallback(async (dates: string[]) => {
    const res = await apiFetch('/api/schedule-overrides/batch-delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ dates }),
    });

    const data = await res.json();

    if (!res.ok) {
      throw new Error(data.error || 'Error eliminant les programacions');
    }

    await fetchOverrides();
    return data;
  }, [fetchOverrides]);

  return {
    overrides,
    loading,
    error,
    upsertDates,
    deleteDates,
    refetch: fetchOverrides,
  };
}
