'use client';

import { useState } from 'react';
import { ImageOff, Play } from 'lucide-react';

/** A small picture of a post or photo. Says so when there is none, instead of a broken image. */
export default function Thumb({ url, className = '', alt = '' }: { url: string | null | undefined; className?: string; alt?: string }) {
  const [broken, setBroken] = useState(false);
  const video = url?.endsWith('.mp4') || url?.endsWith('.mov') || url?.endsWith('.webm');
  return (
    <span className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded bg-canvas text-muted ${className}`}>
      {!url || broken ? <ImageOff aria-label="No picture" size={20} />
        : video ? (
          <>
            <video src={url} muted playsInline preload="metadata" className="h-full w-full object-cover" onError={() => setBroken(true)} />
            <span className="absolute bottom-1.5 left-1.5 rounded bg-dark/80 p-1 text-white"><Play aria-label="Video" size={12} /></span>
          </>
        )
        // eslint-disable-next-line @next/next/no-img-element
        : <img src={url} alt={alt} loading="lazy" className="h-full w-full object-cover" onError={() => setBroken(true)} />}
    </span>
  );
}
