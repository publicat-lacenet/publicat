'use client';

import { useEffect, useState, useRef, useCallback } from 'react';
import VimeoPlayer from './VimeoPlayer';
import VimeoPlayerUniversal from './VimeoPlayerUniversal';
import { useVideoPlay } from '@/hooks/useVideoPlay';

export interface DisplayVideo {
  id: string;
  title: string;
  vimeo_id: string;
  vimeo_hash?: string | null;
  duration_seconds?: number | null;
  thumbnail_url?: string | null;
}

interface VideoZoneProps {
  countPlays?: boolean;
  videos: DisplayVideo[];
  initialIndex?: number;
  showTitle?: boolean;
  titleDuration?: number;
  muted?: boolean;
  useUniversalPlayer?: boolean;
  onVideoChange?: (index: number, video: DisplayVideo) => void;
  onPlaylistEnd?: () => void;
  onError?: (error: Error, video: DisplayVideo) => void;
  onAudioBlocked?: () => void;
}

export default function VideoZone({
  countPlays = false,
  videos,
  initialIndex = 0,
  showTitle = true,
  titleDuration = 5000,
  muted = true,
  useUniversalPlayer = false,
  onVideoChange,
  onPlaylistEnd,
  onError,
  onAudioBlocked,
}: VideoZoneProps) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const watchdogRef = useRef<NodeJS.Timeout | null>(null);
  const errorCountRef = useRef(0);

  const currentVideo = videos[currentIndex];
  const plays = useVideoPlay(countPlays ? currentVideo?.id : undefined, true);

  // Notify parent of video change
  useEffect(() => {
    if (currentVideo) {
      onVideoChange?.(currentIndex, currentVideo);
    }
  }, [currentIndex, currentVideo, onVideoChange]);

  const goToNextVideo = useCallback(() => {
    setIsTransitioning(true);

    setTimeout(() => {
      setCurrentIndex((prevIndex) => {
        const nextIndex = prevIndex + 1;

        if (nextIndex >= videos.length) {
          // End of playlist, restart from beginning
          onPlaylistEnd?.();
          errorCountRef.current = 0;
          return 0;
        }

        return nextIndex;
      });

      setIsTransitioning(false);
    }, 300); // Fade transition duration
  }, [videos.length, onPlaylistEnd]);

  const handleVideoEnd = useCallback(() => {
    errorCountRef.current = 0;
    goToNextVideo();
  }, [goToNextVideo]);

  const handleVideoError = useCallback((error: Error) => {
    console.error('Video error:', error, currentVideo);
    onError?.(error, currentVideo);

    errorCountRef.current += 1;

    // Skip to next video if this one fails
    // But if we've had too many consecutive errors, stop to prevent infinite loop
    if (errorCountRef.current < videos.length) {
      goToNextVideo();
    }
  }, [currentVideo, videos.length, onError, goToNextVideo]);

  // Watchdog timer: if a video doesn't end naturally within the expected time,
  // force advance to the next video. This prevents the display from getting stuck.
  useEffect(() => {
    if (!currentVideo || videos.length <= 1) return;

    // Calculate timeout: use duration_seconds * 1.5 if available, otherwise 120s default
    // Minimum 15s, maximum 180s
    const duration = currentVideo.duration_seconds;
    const timeoutMs = duration
      ? Math.min(Math.max(duration * 1.5 * 1000, 15000), 180000)
      : 120000;

    console.log(`[VideoZone] watchdog armed for "${currentVideo.title}" — ${(timeoutMs / 1000).toFixed(0)}s timeout`);

    watchdogRef.current = setTimeout(() => {
      console.warn(`[VideoZone] watchdog triggered for "${currentVideo.title}" — forcing advance`);
      goToNextVideo();
    }, timeoutMs);

    return () => {
      if (watchdogRef.current) {
        clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
    };
  }, [currentIndex, currentVideo, videos.length, goToNextVideo]);

  // No videos to display
  if (!videos.length || !currentVideo) {
    return null;
  }

  return (
    <div className="relative w-full h-full bg-black overflow-hidden flex items-center justify-center">
      {/* Video Player - centrat verticalment amb aspect ratio 16:9 */}
      <div
        className={`w-full max-h-full aspect-video transition-opacity duration-300 pointer-events-none ${
          isTransitioning ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {useUniversalPlayer ? (
          <VimeoPlayerUniversal
            onPlay={plays.onPlay}
            onTimeUpdate={plays.onTimeUpdate}
            key={currentVideo.id}
            vimeoId={currentVideo.vimeo_id}
            vimeoHash={currentVideo.vimeo_hash}
            autoplay={true}
            muted={muted}
            loop={videos.length === 1}
            controls={false}
            background={false}
            onEnded={handleVideoEnd}
            onError={handleVideoError}
            onAudioBlocked={onAudioBlocked}
            className="w-full h-full"
          />
        ) : (
          <VimeoPlayer
            onPlay={plays.onPlay}
            onTimeUpdate={plays.onTimeUpdate}
            key={currentVideo.id}
            vimeoId={currentVideo.vimeo_id}
            vimeoHash={currentVideo.vimeo_hash}
            autoplay={true}
            muted={muted}
            loop={videos.length === 1}
            controls={false}
            background={false}
            onEnded={handleVideoEnd}
            onError={handleVideoError}
            onAudioBlocked={onAudioBlocked}
            className="w-full h-full"
          />
        )}
      </div>

      {showTitle && (
        <VideoTitle
          key={JSON.stringify([currentIndex, currentVideo.id, titleDuration])}
          title={currentVideo.title}
          position={currentIndex + 1}
          total={videos.length}
          duration={titleDuration}
        />
      )}
    </div>
  );
}

function VideoTitle({ title, position, total, duration }: {
  title: string;
  position: number;
  total: number;
  duration: number;
}) {
  const [isVisible, setIsVisible] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => setIsVisible(false), duration);
    return () => clearTimeout(timer);
  }, [duration]);

  return (
    <div
      className={`absolute bottom-0 left-0 right-0 p-6 bg-gradient-to-t from-black/80 to-transparent transition-opacity duration-500 ${
        isVisible ? 'opacity-100' : 'opacity-0'
      }`}
    >
      <h2 className="text-2xl font-semibold text-white drop-shadow-lg">
        {title}
      </h2>
      {total > 1 && (
        <p className="text-sm text-white/70 mt-1">
          {position} / {total}
        </p>
      )}
    </div>
  );
}
