'use client';

import { useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { RowsSkeleton } from '@/components/Skeleton';
import { Button, Empty, PageHead, Problem } from '@/components/ui';
import { actionName } from '@/lib/activity';
import { api } from '@/lib/api';

type Entry = { actor: string; action: string; subjectId: string | null; createdAt: string; payload: Record<string, unknown> | null };
const PAGE = 40;
const words = (text: string) => text.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const WHO: Record<string, string> = { dashboard: 'you', dashboard_calendar: 'you, on the calendar', compose_batch: 'the drafting automation', publish_due: 'the publishing automation', manual_trigger: 'you, from Automations' };

export default function ActivityPage() {
  const { brand } = useShell();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async (offset: number) => {
    setBusy(true);
    const reply = await api<{ recentActivity: Entry[]; activityHasMore: boolean }>(`/api/stats?activityLimit=${PAGE}&activityOffset=${offset}`);
    setBusy(false);
    if (!reply.ok) return setError(reply.error);
    setEntries((now) => [...now.slice(0, offset), ...reply.data.recentActivity]);
    setMore(reply.data.activityHasMore);
  }, []);
  useEffect(() => {
    load(0);
  }, [load]);

  const days = [...new Set(entries.map((e) => new Date(e.createdAt).toDateString()))];
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Activity log" intro={`Everything you and the system did for ${brand.name}, and for the installation as a whole. Useful when something looks wrong.`} />
      {error && <Problem>{error}</Problem>}
      {days.map((d) => (
        <section key={d}>
          <h2 className="mb-2 text-base font-semibold">{new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-light">
            {entries.filter((e) => new Date(e.createdAt).toDateString() === d).map((e, i) => {
              const details = Object.entries(e.payload ?? {}).filter(([, v]) => v !== null && v !== '');
              return (
                <li key={i} className="grid grid-cols-[3.5rem_minmax(0,1fr)] gap-x-3 px-4 py-2.5 text-sm">
                  <time className="tabular-nums text-muted">{new Date(e.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</time>
                  <div>
                    <p><span className="font-medium">{actionName(e.action)}</span> <span className="text-muted">by {WHO[e.actor] ?? words(e.actor)}</span></p>
                    {details.length > 0 && (
                      <details className="text-xs text-muted">
                        <summary className="cursor-pointer py-1">Details</summary>
                        <dl className="flex flex-col gap-1 break-words pb-1">{details.map(([k, v]) => <div key={k}><dt className="inline font-medium">{words(k)}: </dt><dd className="inline">{typeof v === 'object' ? JSON.stringify(v) : String(v)}</dd></div>)}</dl>
                      </details>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {!busy && !error && entries.length === 0 && <Empty title="Nothing has happened yet">Actions show up here as they happen.</Empty>}
      {busy && <RowsSkeleton what="the log" count={8} />}
      {more && !busy && <div><Button kind="plain" onClick={() => load(entries.length)}>Show older</Button></div>}
    </div>
  );
}
