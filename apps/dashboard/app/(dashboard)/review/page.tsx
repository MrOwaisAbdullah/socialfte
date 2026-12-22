'use client';

import { useCallback, useEffect, useState } from 'react';
import DraftCard, { type Item } from '@/components/review/DraftCard';
import { useShell } from '@/components/shell/Shell';
import { ButtonLink, Empty, Loading, PageHead, Problem, Tabs } from '@/components/ui';
import { api } from '@/lib/api';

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

  const load = useCallback(async () => {
    const reply = await api<{ items: Item[]; counts: Record<string, number> }>(`/api/review?state=${state}${all ? '&all=1' : ''}`);
    if (!reply.ok) return setError(reply.error);
    setError('');
    setData(reply.data);
  }, [state, all]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  // Home links to one draft. It exists only once the list has loaded.
  const loaded = data !== null;
  useEffect(() => {
    if (loaded && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [loaded]);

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
      {!data && !error && <Loading what="posts" />}
      {data?.items.length === 0 && (
        <Empty title={EMPTY[state][0]} action={state === 'review' && <ButtonLink href="/" kind="plain">Go to Home</ButtonLink>}>{EMPTY[state][1]}</Empty>
      )}
      {data?.items.map((item) => <DraftCard key={`${item.id}-${item.contentHash}`} item={item} showBrand={all} onDone={done} />)}
    </div>
  );
}
