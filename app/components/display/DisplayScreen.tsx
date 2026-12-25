'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import { useSearchParams } from 'next/navigation';
import DisplayLayout from './DisplayLayout';
import DisplayHeader from './DisplayHeader';
import VideoZone, { DisplayVideo } from './VideoZone';
import AnnouncementZone, { AnnouncementVideo } from './AnnouncementZone';
import RSSZone from './RSSZone';
import TickerBar from './TickerBar';
import StandbyScreen from './StandbyScreen';
import { usePlaybackDay } from '@/hooks/usePlaybackDay';

interface DisplayConfig {
  center: {
    id: string;
    name: string;
    logo_url: string | null;
  };
  current_playlist: {
    id: string;
    name: string;
    kind: string;
    video_count: number;
  } | null;
  announcements_playlist: {
    id: string;
    name: string;
    video_count: number;
  } | null;
  rss_settings: {
    seconds_per_item: number;
    seconds_per_feed: number;
    image_height_percent: number;
  };
  display_settings: {
    show_header: boolean;
    show_clock: boolean;
    show_ticker: boolean;
    ticker_speed: number;
    default_playlist_mode: 'permanent' | 'weekday';
    standby_message: string;
    announcement_volume: number;
    announcement_mode: string;
  };
  ticker_playlist_id: string | null;
}

interface DisplayScreenProps {
  centerId: string;
  playlistOverride?: string;
  /** Use w-full h-full instead of w-screen h-screen (for embedded preview) */
  embedded?: boolean;
}

export default function DisplayScreen({
  centerId,
  playlistOverride,
  embedded = false,
}: DisplayScreenProps) {
  const sizeClass = embedded ? 'w-full h-full' : 'w-screen h-screen';
  const searchParams = useSearchParams();
  const useUniversalPlayer = searchParams.get('player') !== 'sdk';
  const [config, setConfig] = useState<DisplayConfig | null>(null);
  const [mainVideos, setMainVideos] = useState<DisplayVideo[]>([]);
  const [announcementVideos, setAnnouncementVideos] = useState<AnnouncementVideo[]>([]);
  const day = usePlaybackDay();
  const [loadedDay, setLoadedDay] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // For non-embedded displays, try audio enabled by default
  const [audioEnabled, setAudioEnabled] = useState(!embedded);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const cursorTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const initialClickDoneRef = useRef(false);

  // Fetch display config
  const fetchConfig = useCallback(async () => {
    try {
      const params = new URLSearchParams({ centerId });
      if (playlistOverride) {
        params.append('playlist', playlistOverride);
      }

      const response = await fetch(`/api/display/config?${params}`, { cache: 'no-store' });

      if (!response.ok) {
        throw new Error('Error fetching display config');
      }

      const data: DisplayConfig = await response.json();
      return data;
    } catch (err) {
      console.error('Error fetching config:', err);
      throw err;
    }
  }, [centerId, playlistOverride]);

  // Fetch playlist videos
  const fetchPlaylistVideos = useCallback(async (playlistId: string): Promise<DisplayVideo[]> => {
    try {
      const response = await fetch(`/api/display/playlist/${playlistId}`, { cache: 'no-store' });

      if (!response.ok) {
        throw new Error('Error fetching playlist');
      }

      const data = await response.json();
      return data.videos || [];
    } catch (err) {
      console.error('Error fetching playlist:', err);
      throw err;
    }
  }, []);

  // Retirar els reproductors del dia anterior abans d'esperar la xarxa.
  useEffect(() => {
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout>;
    async function loadDisplay() {
      try {
        const displayConfig = await fetchConfig();
        if (cancelled) return;
        const [main, announcements] = await Promise.allSettled([
          displayConfig.current_playlist?.id ? fetchPlaylistVideos(displayConfig.current_playlist.id) : [],
          displayConfig.announcements_playlist?.id ? fetchPlaylistVideos(displayConfig.announcements_playlist.id) : [],
        ]);
        if (cancelled) return;
        if (main.status === 'rejected') throw main.reason;
        setConfig(displayConfig);
        setMainVideos(main.value);
        setAnnouncementVideos(announcements.status === 'fulfilled' ? announcements.value : []);
        if (announcements.status === 'rejected') retry = setTimeout(loadDisplay, 60000);
        setError(null);
      } catch {
        if (!cancelled) {
          setError('Error carregant la configuració');
          retry = setTimeout(loadDisplay, 60000);
        }
      } finally {
        if (!cancelled) setLoadedDay(day);
      }
    }

    loadDisplay();
    return () => {
      cancelled = true;
      clearTimeout(retry);
    };
  }, [day, fetchConfig, fetchPlaylistVideos]);

  // Hide cursor after inactivity
  useEffect(() => {
    const hideCursor = () => {
      if (containerRef.current) {
        containerRef.current.style.cursor = 'none';
      }
    };

    const showCursor = () => {
      if (containerRef.current) {
        containerRef.current.style.cursor = 'default';
      }

      if (cursorTimeoutRef.current) {
        clearTimeout(cursorTimeoutRef.current);
      }

      cursorTimeoutRef.current = setTimeout(hideCursor, 3000);
    };

    // Initial hide after 3 seconds
    cursorTimeoutRef.current = setTimeout(hideCursor, 3000);

    // Show cursor on mouse move
    const container = containerRef.current;
    container?.addEventListener('mousemove', showCursor);

    return () => {
      if (cursorTimeoutRef.current) {
        clearTimeout(cursorTimeoutRef.current);
      }
      container?.removeEventListener('mousemove', showCursor);
    };
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      containerRef.current?.requestFullscreen?.();
    } else {
      document.exitFullscreen?.();
    }
  }, []);

  // Fullscreen on F11 or click
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F11') {
        e.preventDefault();
        toggleFullscreen();
      }
    };

    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [toggleFullscreen]);

  // Loading state
  if (loadedDay !== day) {
    return (
      <div className={`${sizeClass} bg-black flex items-center justify-center`}>
        <div className="text-white text-xl">Carregant...</div>
      </div>
    );
  }

  // Error state
  if (error) {
    return (
      <div className={`${sizeClass} bg-black flex items-center justify-center`}>
        <div className="text-red-500 text-xl">{error}</div>
      </div>
    );
  }

  // No config
  if (!config) {
    return (
      <div className={`${sizeClass} bg-black flex items-center justify-center`}>
        <div className="text-gray-500 text-xl">Configuració no disponible</div>
      </div>
    );
  }

  const { display_settings, rss_settings, center } = config;

  // Standby if no main videos
  if (mainVideos.length === 0) {
    return (
      <div ref={containerRef} className={`${sizeClass} select-none`} onDoubleClick={toggleFullscreen}>
        <StandbyScreen
          message={display_settings.standby_message}
          centerLogo={center.logo_url}
          centerName={center.name}
        />
      </div>
    );
  }

  const handleClick = () => {
    // First click: enable audio + enter fullscreen (useful for TVs)
    if (!initialClickDoneRef.current) {
      initialClickDoneRef.current = true;
      if (audioBlocked && !audioEnabled) {
        setAudioBlocked(false);
        setAudioEnabled(true);
      }
      if (!document.fullscreenElement) {
        containerRef.current?.requestFullscreen?.();
      }
    }
  };

  return (
    <div ref={containerRef} className={`${sizeClass} select-none`} onClick={handleClick} onDoubleClick={toggleFullscreen}>
      <DisplayLayout
        showHeader={display_settings.show_header}
        headerContent={
          display_settings.show_header ? (
            <DisplayHeader
              centerLogo={center.logo_url}
              centerName={center.name}
              showClock={display_settings.show_clock}
            />
          ) : undefined
        }
        mainZone={
          <VideoZone
            videos={mainVideos}
            countPlays={!embedded}
            showTitle={true}
            titleDuration={5000}
            muted={embedded || !audioEnabled}
            useUniversalPlayer={useUniversalPlayer}
            onAudioBlocked={() => {
              // Browser blocked autoplay with sound, fallback to muted
              setAudioBlocked(true);
              setAudioEnabled(false);
            }}
          />
        }
        announcementZone={
          display_settings.announcement_mode !== 'none' && announcementVideos.length > 0 ? (
            <AnnouncementZone
              videos={announcementVideos}
              volume={display_settings.announcement_volume}
              showFallback={true}
              centerLogo={center.logo_url}
              mode={(display_settings.announcement_mode as 'video' | 'video_360p' | 'slideshow') || 'video'}
            />
          ) : undefined
        }
        rssZone={
          <RSSZone
            centerId={center.id}
            secondsPerItem={rss_settings.seconds_per_item}
            secondsPerFeed={rss_settings.seconds_per_feed}
            imageHeightPercent={rss_settings.image_height_percent}
          />
        }
        tickerZone={
          display_settings.show_ticker ? (
            <TickerBar
              centerId={center.id}
              playlistId={config.ticker_playlist_id}
              speed={display_settings.ticker_speed}
            />
          ) : undefined
        }
      />
    </div>
  );
}
