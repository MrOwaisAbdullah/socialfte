'use client';

// What needs attention across every brand, and the switch that stops them all.
import { useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { PanelSkeleton } from '@/components/Skeleton';
import { Button } from '@/components/ui';
import { api } from '@/lib/api';

type State = { problems: string[]; spentUsd: number; allPaused: boolean };

export default function Health() {
  const { ask, toast, reload } = useShell();
  const [state, setState] = useState<State | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    const reply = await api<State>('/api/health');
    if (reply.ok) setState(reply.data);
    setFailed(!reply.ok);
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (failed) return null; // the brands below still say how each one is
  if (!state) return <PanelSkeleton what="what needs attention" />;

  async function pause() {
    const paused = !state!.allPaused;
    const sure = await ask(paused
      ? { title: 'Pause publishing for every brand?', text: 'Approved posts wait until you resume. Drafts are still made.', yes: 'Pause all publishing', danger: true }
      : { title: 'Resume publishing for every brand?', text: 'Approved posts whose time has passed go out in the next few minutes. This also resumes brands you paused one by one.', yes: 'Resume all publishing' });
    if (!sure) return;
    const reply = await api('/api/publishing/pause', { method: 'POST', body: { paused } });
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    toast({ text: paused ? 'Publishing is paused for every brand.' : 'Publishing is on again.' });
    await Promise.all([load(), reload()]);
  }

  return (
    <section aria-label="Across all brands" className="flex flex-col gap-2 rounded-xl border border-line bg-light p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p>
          <span className="font-semibold">{state.allPaused ? 'Publishing is paused everywhere.' : state.problems.length ? `${state.problems.length} ${state.problems.length === 1 ? 'thing needs' : 'things need'} attention.` : 'Everything is running.'}</span>
          <span className="text-muted"> AI models cost ${state.spentUsd.toFixed(2)} this month.</span>
        </p>
        <Button kind={state.allPaused ? 'good' : 'danger'} onClick={pause}>{state.allPaused ? 'Resume all publishing' : 'Pause all publishing'}</Button>
      </div>
      {state.problems.length > 0 && <ul className="list-disc break-words pl-5 leading-relaxed text-dark marker:text-bad">{state.problems.map((p) => <li key={p}>{p}</li>)}</ul>}
    </section>
  );
}
