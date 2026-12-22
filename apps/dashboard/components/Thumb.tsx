'use client';

import { useEffect, useRef, useState } from 'react';
import { ImageOff, Play } from 'lucide-react';

export const isVideo = (url: string | null | undefined) => /\.(mp4|mov|webm)$/i.test(url ?? '');
const STILL = '#t=1.5'; // reels fade in from black, so the first frame shows nothing

/** The whole picture of a post or photo, never cropped. A blurred copy fills what is left of the frame. */
export default function Thumb({ url, className = '', alt = '' }: { url: string | null | undefined; className?: string; alt?: string }) {
  const [broken, setBroken] = useState(false);
  const [near, setNear] = useState(false);
  const frame = useRef<HTMLSpanElement>(null);
  const video = isVideo(url);
  // A page of videos would all load at once. Each waits until it is close to the screen.
  useEffect(() => {
    if (!video) return;
    const watch = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setNear(true);
      watch.disconnect();
    }, { rootMargin: '200px' });
    watch.observe(frame.current!);
    return () => watch.disconnect();
  }, [video]);

  return (
    <span ref={frame} className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-md text-muted ${video && !broken ? 'bg-dark' : 'bg-canvas'} ${className}`}>
      {!url || broken ? <ImageOff aria-label="No picture" size={20} />
        : video ? (
          <>
            {near && <video src={url + STILL} muted playsInline preload="metadata" className="h-full w-full object-contain" onError={() => setBroken(true)} />}
            <span className="absolute bottom-1.5 left-1.5 rounded bg-white/90 p-1 text-dark"><Play aria-label="Video" size={12} /></span>
          </>
        ) : (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="" aria-hidden loading="lazy" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-xl" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={alt} loading="lazy" className="relative h-full w-full object-contain" onError={() => setBroken(true)} />
          </>
        )}
    </span>
  );
}

/** A video to watch. It rests on a frame that shows something and plays from the start. */
export function Player({ url, className = '' }: { url: string; className?: string }) {
  const started = useRef(false);
  return (
    <video src={url + STILL} controls playsInline preload="metadata" className={`w-full rounded-md bg-dark ${className}`}
      onPlay={(e) => { if (!started.current) e.currentTarget.currentTime = 0; started.current = true; }} />
  );
}
