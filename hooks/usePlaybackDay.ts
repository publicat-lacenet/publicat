'use client';

import { useEffect, useState } from 'react';
import { getMadridToday, nextMadridMidnight } from '@/lib/video-retention';

// Una pantalla pot passar dies oberta o tornar d'una suspensió.
export function usePlaybackDay() {
  const [day, setDay] = useState(() => getMadridToday());
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function checkDay() {
      clearTimeout(timer);
      const now = new Date();
      setDay(getMadridToday(now));
      timer = setTimeout(checkDay, nextMadridMidnight(now) - now.getTime());
    }
    checkDay();
    window.addEventListener('pageshow', checkDay);
    document.addEventListener('visibilitychange', checkDay);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', checkDay);
      document.removeEventListener('visibilitychange', checkDay);
    };
  }, []);
  return day;
}
