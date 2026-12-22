'use client';

import { useCallback, useEffect, useState } from 'react';

type State = { problems: string[]; spentUsd: number; allPaused: boolean };

export default function Health() {
  const [state, setState] = useState<State | null>(null);
  const load = useCallback(async () => {
    const res = await fetch('/api/health').catch(() => null);
    if (res?.ok) setState(await res.json());
  }, []);
  useEffect(() => {
    load();
  }, [load]);
  if (!state) return null;

  async function pause() {
    const paused = !state!.allPaused;
    const res = await fetch('/api/publishing/pause', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ paused }),
    }).catch(() => null);
    if (!res?.ok) return alert('Could not change it. Try again.');
    await load();
  }

  return (
    <section aria-label="Health" className="flex flex-col gap-2 rounded-lg border border-dark/10 p-3 font-body text-sm text-dark">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span>
          {state.allPaused ? <strong className="text-red-700">Publishing is paused.</strong>
            : state.problems.length ? `${state.problems.length} thing(s) need attention.` : 'Everything is running.'}
          <span className="ml-2 text-muted">Models this month: ${state.spentUsd.toFixed(2)}</span>
        </span>
        <button onClick={pause} className={`min-h-11 rounded-md px-4 font-medium ${state.allPaused ? 'bg-green-700 text-white' : 'bg-red-700 text-white'}`}>
          {state.allPaused ? 'Resume publishing' : 'Pause all publishing'}
        </button>
      </div>
      {state.problems.length > 0 && (
        <ul className="list-disc pl-5">{state.problems.map((p) => <li key={p}>{p}</li>)}</ul>
      )}
    </section>
  );
}
