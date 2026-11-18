'use client';

import { useState, useEffect } from 'react';
import Image from 'next/image';

export interface SlideshowVideo {
  id: string;
  title: string;
  frames_urls?: string[];
  thumbnail_url?: string | null;
}

const PRIMARY_COLOR = '#FEDD2C';

interface AnnouncementSlideshowProps {
  videos: SlideshowVideo[];
  intervalSeconds?: number;
  centerLogo?: string | null;
  showFallback?: boolean;
}

export default function AnnouncementSlideshow({
  videos,
  intervalSeconds = 4,
  centerLogo,
  showFallback = true,
}: AnnouncementSlideshowProps) {
  // Construir llista plana de frames de tots els vídeos:
  // [video1_frame0, video1_frame1, ..., video2_frame0, ...]
  // Si un vídeo no té frames, usar thumbnail com a frame únic (o saltar)
  const allFrames = buildFrameList(videos);

  // No hi ha frames — mostrar fallback
  if (allFrames.length === 0) {
    if (!showFallback) return null;

    return (
      <div
        className="w-full h-full flex items-center justify-center"
        style={{ backgroundColor: PRIMARY_COLOR }}
      >
        {centerLogo ? (
          <Image
            src={centerLogo}
            alt="Logo"
            width={80}
            height={80}
            className="object-contain opacity-80"
          />
        ) : (
          <Image
            src="/logo_videos.png"
            alt="PUBLI*CAT"
            width={80}
            height={80}
            className="object-contain opacity-80"
          />
        )}
      </div>
    );
  }

  return <SlideshowFrames key={allFrames.length} frames={allFrames} videos={videos} intervalSeconds={intervalSeconds} />;
}

function SlideshowFrames({ frames, videos, intervalSeconds }: {
  frames: string[];
  videos: SlideshowVideo[];
  intervalSeconds: number;
}) {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [visible, setVisible] = useState(true);
  const frameCount = frames.length;

  useEffect(() => {
    if (frameCount <= 1) return;

    let fadeTimer: ReturnType<typeof setTimeout> | undefined;
    const rotationTimer = setInterval(() => {
      setVisible(false);
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(() => {
        setCurrentIndex((index) => (index + 1) % frameCount);
        setVisible(true);
      }, 300);
    }, Math.max(intervalSeconds * 1000, 301));

    return () => {
      clearInterval(rotationTimer);
      clearTimeout(fadeTimer);
    };
  }, [frameCount, intervalSeconds]);

  const currentFrame = frames[currentIndex];

  return (
    <div className="relative w-full h-full bg-black overflow-hidden">
      <div
        className="w-full h-full transition-opacity duration-300"
        style={{ opacity: visible ? 1 : 0 }}
      >
        {currentFrame && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={currentFrame}
            onError={({ currentTarget }) => {
              const thumbnail = videos.find(video => video.frames_urls?.includes(currentFrame))?.thumbnail_url;
              // Si s'ha eliminat una captura de Storage, conservar la miniatura de l'anunci.
              if (thumbnail && currentTarget.src !== new URL(thumbnail, window.location.href).href) {
                currentTarget.src = thumbnail;
              }
            }}
            alt=""
            className="w-full h-full object-contain"
            draggable={false}
          />
        )}
      </div>
    </div>
  );
}

function buildFrameList(videos: SlideshowVideo[]): string[] {
  const frames: string[] = [];

  for (const video of videos) {
    if (video.frames_urls && video.frames_urls.length > 0) {
      frames.push(...video.frames_urls);
    } else if (video.thumbnail_url) {
      frames.push(video.thumbnail_url);
    }
    // Si no té cap recurs visual, saltar el vídeo
  }

  return frames;
}
