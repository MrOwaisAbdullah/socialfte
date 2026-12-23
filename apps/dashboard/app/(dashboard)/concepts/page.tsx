'use client';

// Ideas for the first drafting engine: angles on one photo, used once approved.
// Brands on the new engine plan their own topics and do not see this page.
import { useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import Thumb from '@/components/Thumb';
import { PostSkeleton } from '@/components/Skeleton';
import { Button, Empty, PageHead, Problem, Tabs } from '@/components/ui';
import { api } from '@/lib/api';
import { day } from '@/lib/when';

type Idea = { id: string; conceptType: string; headlines: string[]; captions: string[]; creativeDirection: string; state: string; createdAt: string; assetFilename: string | null; assetUrl: string | null };
type State = 'draft' | 'approved' | 'used' | 'rejected';
const EMPTY: Record<State, string> = { draft: 'Ask for new ideas, then approve the ones worth posting.', approved: 'Ideas you approve wait here for the next drafts.', used: 'Ideas that became posts show up here.', rejected: 'Nothing was rejected.' };

export default function IdeasPage() {
  const { toast } = useShell();
  const [state, setState] = useState<State>('draft');
  const [ideas, setIdeas] = useState<Idea[] | null>(null);
  const [error, setError] = useState('');
  const [making, setMaking] = useState(false);

  const load = useCallback(async () => {
    const reply = await api<Idea[]>(`/api/concepts?state=${state}`);
    if (reply.ok) setIdeas(reply.data);
    else setError(reply.error);
  }, [state]);
  useEffect(() => {
    setIdeas(null);
    load();
  }, [load]);

  async function make() {
    setMaking(true);
    const reply = await api('/api/jobs', { method: 'POST', body: { job_id: 'create_concepts' } });
    if (!reply.ok) toast({ text: reply.error, bad: true });
    // The worker only says it has started, so look until it has finished.
    for (let i = 0; reply.ok && i < 60; i++) {
      await new Promise((r) => setTimeout(r, 2000));
      const jobs = await api<{ id: string; last_run: { status: string } | null }[]>('/api/jobs');
      if (!jobs.ok || jobs.data.find((j) => j.id === 'create_concepts')?.last_run?.status !== 'running') break;
    }
    setMaking(false);
    await load();
  }

  async function decide(idea: Idea, next: 'approved' | 'rejected') {
    const reply = await api(`/api/concepts/${idea.id}`, { method: 'PATCH', body: { state: next } });
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    toast({ text: next === 'approved' ? 'Approved. A coming draft will use it.' : 'Rejected.' });
    await load();
  }

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="Photo ideas" intro="Ways to post about one of your photos. Drafts are made from the ideas you approve." action={<Button busy={making} onClick={make}>{making ? 'Making ideas' : 'Make new ideas'}</Button>} />
      <Tabs label="Which ideas" value={state} onChange={setState} items={[{ id: 'draft', label: 'To decide' }, { id: 'approved', label: 'Approved' }, { id: 'used', label: 'Used' }, { id: 'rejected', label: 'Rejected' }]} />
      {error && <Problem>{error}</Problem>}
      {!ideas && !error && <PostSkeleton what="ideas" count={2} shape="aspect-square" />}
      {ideas?.length === 0 && <Empty title="No ideas here">{EMPTY[state]}</Empty>}
      <ul className="flex flex-col gap-4">
        {ideas?.map((idea) => (
          <li key={idea.id} className="grid gap-5 rounded-xl border border-line bg-light p-4 text-sm leading-relaxed sm:grid-cols-[14rem_minmax(0,1fr)] sm:p-5">
            <Thumb url={idea.assetUrl} alt="The photo this idea is for" className="aspect-square w-full" />
            <div className="flex flex-col gap-3">
            <div>
              <h2 className="text-lg font-semibold">{idea.headlines[0] ?? 'Untitled'}</h2>
              <p className="text-muted first-letter:uppercase">{idea.conceptType.replace(/-/g, ' ')}{idea.assetFilename && `, from ${idea.assetFilename}`}, {day(idea.createdAt)}</p>
            </div>
            {idea.captions[0] && <p className="max-w-prose whitespace-pre-wrap">{idea.captions[0]}</p>}
            <details>
              <summary className="flex min-h-11 cursor-pointer items-center font-medium text-accent">Other headlines and captions</summary>
              <ul className="flex max-w-prose list-disc flex-col gap-1.5 pl-5">{[...idea.headlines.slice(1), ...idea.captions.slice(1)].map((t, i) => <li key={i}>{t}</li>)}</ul>
              {idea.creativeDirection && <p className="mt-3 max-w-prose text-muted">{idea.creativeDirection}</p>}
            </details>
            <div className="flex flex-wrap gap-2">
              {(state === 'draft' || state === 'rejected') && <Button kind="good" onClick={() => decide(idea, 'approved')}>Approve</Button>}
              {(state === 'draft' || state === 'approved') && <Button kind="danger" onClick={() => decide(idea, 'rejected')}>Reject</Button>}
            </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
