'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import DraftCard, { type Item } from '@/components/review/DraftCard';
import { useShell } from '@/components/shell/Shell';
import { PostSkeleton } from '@/components/Skeleton';
import { Button, ButtonLink, Empty, PageHead, Problem, Tabs } from '@/components/ui';
import Thumb from '@/components/Thumb';
import { api } from '@/lib/api';
import { formatName, platformName } from '@/lib/platforms';

type State = 'review' | 'approved' | 'failed' | 'publish_unknown';
const EMPTY: Record<State, [string, string]> = {
  review: ['Nothing to review', 'New drafts are made every day at 4:00 on the brand\'s clock. You can also make some now from Home.'],
  approved: ['Nothing is scheduled', 'Posts you approve wait here until they go out. You can still take them back.'],
  failed: ['Nothing failed', 'A post that could not be sent shows up here with the reason.'],
  publish_unknown: ['Nothing to check', 'If a platform never answered, the post waits here until you say whether it is live.'],
};

export default function ReviewPage() {
  const { brand, brands, reload } = useShell();
  const [state, setState] = useState<State>('review');
  const [all, setAll] = useState(false);
  const [data, setData] = useState<{ items: Item[]; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLUListElement>(null);

  const load = useCallback(async () => {
    const reply = await api<{ items: Item[]; counts: Record<string, number> }>(`/api/review?state=${state}${all ? '&all=1' : ''}${window.location.hash ? `&first=${window.location.hash.slice(1)}` : ''}`);
    if (!reply.ok) return setError(reply.error);
    setError('');
    setData(reply.data);
  }, [state, all]);

  useEffect(() => {
    setData(null);
    setAt(0);
    load();
  }, [load]);

  // Home links to one draft. It exists only once the list has loaded.
  const loaded = data !== null;
  useEffect(() => {
    if (!loaded || !window.location.hash) return;
    const asked = data.items.findIndex((i) => i.id === window.location.hash.slice(1));
    if (asked >= 0) setAt(asked);
    window.history.replaceState(null, '', '/review');
    // Only when a list arrives. Going on from there is the person's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // One post at a time. A decided post leaves the list, so the next one takes its place.
  const items = data?.items ?? [];
  const place = Math.min(at, Math.max(items.length - 1, 0));
  const item = items[place];
  const total = Math.max(data?.counts[state] ?? 0, items.length);
  useEffect(() => {
    const row = strip.current;
    const tile = row?.children[place] as HTMLElement | undefined;
    // Moves the strip alone. scrollIntoView would move the page as well.
    if (row && tile) row.scrollLeft = tile.offsetLeft - row.offsetLeft - row.clientWidth / 2 + tile.clientWidth / 2;
  }, [place, items.length]);

  const done = async () => {
    await Promise.all([load(), reload()]);
  };
  const tab = (id: State, label: string) => ({ id, label, count: data?.counts[id], quiet: id === 'approved' });

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="Review" intro="Check the picture and the words, then approve or reject. Nothing goes out without your approval."
        action={brands.length > 1 && (
          <div role="group" aria-label="Whose posts" className="flex rounded-md border border-dark/25 bg-white p-0.5 text-sm">
            {[false, true].map((value) => (
              <button key={String(value)} type="button" aria-pressed={all === value} onClick={() => setAll(value)}
                className={`min-h-10 rounded px-3 ${all === value ? 'bg-primary font-semibold text-white' : 'text-dark'}`}>{value ? 'All brands' : `Only ${brand.name}`}</button>
            ))}
          </div>
        )} />
      <Tabs label="Which posts" value={state} onChange={setState} items={[
        tab('review', 'To review'), tab('approved', 'Scheduled'), tab('failed', 'Failed'),
        // Rare, so it is only offered when there is one.
        ...(data?.counts.publish_unknown || state === 'publish_unknown' ? [tab('publish_unknown', 'Check if live')] : []),
      ]} />
      {error && <Problem>{error}</Problem>}
      {!data && !error && <PostSkeleton what="posts" strip />}
      {data?.items.length === 0 && (
        <Empty title={EMPTY[state][0]} action={state === 'review' && <ButtonLink href="/" kind="plain">Go to Home</ButtonLink>}>{EMPTY[state][1]}</Empty>
      )}
      {item && (
        <>
          {items.length > 1 && (
            <div className="flex items-center gap-2">
              <Button kind="plain" aria-label="Post before" className="!px-3" disabled={place === 0} onClick={() => setAt(place - 1)}><ChevronLeft aria-hidden size={18} /></Button>
              <ul ref={strip} aria-label="Posts in this list" className="no-bar flex min-w-0 flex-1 gap-2 overflow-x-auto p-1">
                {items.map((one, i) => (
                  <li key={one.id} className="shrink-0">
                    <button type="button" onClick={() => setAt(i)} aria-current={i === place || undefined} aria-label={`Post ${i + 1}, ${formatName(one.format)} for ${platformName(one.platform)}`}
                      className={`block rounded-md ${i === place ? 'ring-[3px] ring-dark' : 'opacity-60 hover:opacity-100'}`}><Thumb url={one.images[0]} className="h-16 w-14" /></button>
                  </li>
                ))}
              </ul>
              <Button kind="plain" aria-label="Next post" className="!px-3" disabled={place === items.length - 1} onClick={() => setAt(place + 1)}><ChevronRight aria-hidden size={18} /></Button>
              <span className="hidden whitespace-nowrap text-sm tabular-nums text-muted sm:block">{place + 1} of {total}</span>
            </div>
          )}
          <DraftCard key={`${item.id}-${item.contentHash}`} item={item} showBrand={all} onDone={done} />
        </>
      )}
    </div>
  );
}
