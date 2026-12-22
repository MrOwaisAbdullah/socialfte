'use client';

// How the image will sit on the platform: the feed, the parts the app's own
// controls cover, and the square the profile grid crops to.
import { useState } from 'react';

export default function Preview({ images, platform }: { images: string[]; platform: string }) {
  const [at, setAt] = useState(0);
  const [guide, setGuide] = useState<'none' | 'safe' | 'grid'>('none');
  if (images.length === 0) return <p className="rounded bg-dark/5 p-6 text-center font-body text-sm text-muted">No image yet.</p>;
  const url = images[Math.min(at, images.length - 1)];
  const video = url.endsWith('.mp4');
  return (
    <div className="flex flex-col gap-2">
      <div className="relative mx-auto w-full max-w-md overflow-hidden rounded-md bg-dark/5">
        {video
          ? <video src={url} controls muted playsInline className="w-full" />
          // eslint-disable-next-line @next/next/no-img-element
          : <img src={url} alt={images.length > 1 ? `Slide ${at + 1} of ${images.length}` : 'The post image'} className="w-full" />}
        {guide === 'safe' && (
          <div aria-hidden className="pointer-events-none absolute inset-0">
            <div className="absolute inset-x-0 top-0 h-[11%] bg-red-500/30" />
            <div className="absolute inset-x-0 bottom-0 h-[16%] bg-red-500/30" />
          </div>
        )}
        {guide === 'grid' && (
          <div aria-hidden className="pointer-events-none absolute inset-0 flex items-center">
            <div className="aspect-square w-full border-4 border-red-500 shadow-[0_0_0_999px_rgba(0,0,0,0.45)]" />
          </div>
        )}
      </div>
      <div className="flex flex-wrap justify-center gap-2 font-body text-xs">
        {images.length > 1 && images.map((image, i) => (
          <button key={image} onClick={() => setAt(i)} aria-pressed={i === at}
            className={`min-h-11 min-w-11 rounded ${i === at ? 'bg-primary text-light' : 'bg-dark/10 text-dark'}`}>{i + 1}</button>
        ))}
        {!video && ([['safe', platform === 'tiktok' || platform === 'youtube_shorts' ? 'Areas the app covers' : 'Edges to keep clear'], ['grid', 'Profile grid crop']] as const).map(([key, label]) => (
          <button key={key} onClick={() => setGuide(guide === key ? 'none' : key)} aria-pressed={guide === key}
            className={`min-h-11 rounded px-3 ${guide === key ? 'bg-primary text-light' : 'bg-dark/10 text-dark'}`}>{label}</button>
        ))}
      </div>
    </div>
  );
}
