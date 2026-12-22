'use client';

import { useCallback, useEffect, useState } from 'react';
import Health from '@/components/review/Health';
import DraftCard, { type Item } from '@/components/review/DraftCard';
import { STATE_LABELS } from '@/lib/post-states';

const TABS = ['review', 'approved', 'failed', 'publish_unknown'];

export default function ReviewPage() {
  const [state, setState] = useState('review');
  const [all, setAll] = useState(false);
  const [data, setData] = useState<{ items: Item[]; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await fetch(`/api/review?state=${state}${all ? '&all=1' : ''}`);
    if (!res.ok) return setError('Could not load the drafts.');
    setError('');
    setData(await res.json());
  }, [state, all]);

  useEffect(() => {
    setData(null);
    load();
  }, [load]);

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <h1 className="font-heading text-3xl text-primary">Review</h1>
      <Health />
      <div className="flex flex-wrap items-center gap-2">
        {TABS.map((tab) => (
          <button key={tab} onClick={() => setState(tab)} aria-pressed={state === tab}
            className={`min-h-11 rounded-md px-3 font-body text-sm ${state === tab ? 'bg-primary text-light' : 'bg-dark/10 text-dark'}`}>
            {STATE_LABELS[tab]} {data ? `(${data.counts[tab] ?? 0})` : ''}
          </button>
        ))}
        <label className="ml-auto flex min-h-11 items-center gap-2 font-body text-sm text-dark">
          <input type="checkbox" className="h-4 w-4" checked={all} onChange={(e) => setAll(e.target.checked)} />
          All brands
        </label>
      </div>
      {error && <p role="alert" className="font-body text-sm text-red-700">{error}</p>}
      {!data && !error && <p className="font-body text-sm text-muted">Loading…</p>}
      {data?.items.length === 0 && <p className="font-body text-sm text-muted">Nothing here.</p>}
      {data?.items.map((item) => <DraftCard key={`${item.id}-${item.contentHash}`} item={item} showBrand={all} onDone={load} />)}
    </div>
  );
}
