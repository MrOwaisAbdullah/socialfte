'use client';

import { useCallback, useEffect, useState } from 'react';
import ScheduleEditor from '@/components/ScheduleEditor';
import { useShell } from '@/components/shell/Shell';
import { Button, Loading, PageHead, Tag } from '@/components/ui';
import { api } from '@/lib/api';
import { when } from '@/lib/when';

type Job = {
  id: string; name: string; next_run: string | null; schedule_text: string;
  last_run: { status: 'running' | 'success' | 'failed'; trigger: string; started_at: string; error: string | null } | null;
};
// What each one does, for a person who did not write it. The order is that of a post's life.
const KNOWN: Record<string, [string, string]> = {
  compose_batch: ['Make drafts', 'Drafts new posts for each brand at 4:00 on its own clock. It checks often whose turn it is.'],
  create_concepts: ['Think of photo ideas', 'For brands on the first drafting engine.'],
  notify_review: ['Tell you about new drafts', 'Sends the posts waiting for review to Discord.'],
  publish_due: ['Publish approved posts', 'Sends every approved post whose time has come.'],
  collect_metrics: ['Collect results', 'Reads likes, reach and comments from each platform.'],
  weekly_digest: ['Weekly summary', 'Sums up how the week went.'],
  protect_photos: ['Study new photos', 'Finds faces and products, so text never covers them.'],
  retag_assets: ['Describe photos', 'Looks again at photos that were not described.'],
  process_footage: ['Prepare videos', 'Cleans the sound of uploaded videos and picks a cover.'],
  fetch_sources: ['Read news sources', 'Reads new links and drops news that is out of date.'],
  check_renders: ['Finish stuck videos', 'Tries again when a video never came back.'],
  refresh_tokens: ['Renew sign-ins', 'Keeps the connected accounts signed in.'],
};
const TRIALS: Record<string, [string, string]> = {
  shadow_drafts: ['Make 3 test posts', 'Shows what the new drafting engine does. Test posts appear in Review and can never be published.'],
  shadow_reel: ['Make 1 test reel', 'The same for a video. It can take ten minutes or more.'],
};

export default function AutomationsPage() {
  const { toast, reload } = useShell();
  const [jobs, setJobs] = useState<Job[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<Job | null>(null);
  const [started, setStarted] = useState<string[]>([]);

  const load = useCallback(async () => {
    const reply = await api<Job[]>('/api/jobs');
    if (!reply.ok) return setError(reply.error);
    setError('');
    setJobs(reply.data);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const running = (job: Job) => started.includes(job.id) || job.last_run?.status === 'running';
  const active = jobs?.some(running) ?? false;
  useEffect(() => {
    if (!active) return;
    const timer = setInterval(async () => {
      await load();
      setStarted([]); // from here on the worker's own word counts
    }, 4000);
    return () => clearInterval(timer);
  }, [active, load]);

  async function run(job: Job, title: string) {
    setStarted((now) => [...now, job.id]);
    const reply = await api('/api/jobs', { method: 'POST', body: { job_id: job.id } });
    if (reply.ok) toast({ text: `Started: ${title.toLowerCase()}.` });
    else {
      setStarted((now) => now.filter((id) => id !== job.id));
      toast({ text: reply.error, bad: true });
    }
    await reload();
  }

  const row = (job: Job, [title, text]: [string, string], trial = false) => (
    <li key={job.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 text-sm">
      <div className="min-w-0 flex-1 basis-72">
        <p className="flex flex-wrap items-center gap-2 font-semibold">{title}
          {running(job) ? <Tag tone="info">Running</Tag> : job.last_run?.status === 'failed' ? <Tag tone="bad">Failed last time</Tag> : null}
        </p>
        <p className="text-muted">{text}</p>
        <p className="mt-1 text-xs text-muted">{!trial && `${job.schedule_text}. `}{job.last_run ? `Last ran ${when(job.last_run.started_at)}.` : 'Has not run yet.'}</p>
        {job.last_run?.status === 'failed' && job.last_run.error && <p className="mt-1 break-words text-xs text-bad">{job.last_run.error}</p>}
      </div>
      <div className="flex gap-2">
        {!trial && <Button kind="plain" onClick={() => setEditing(job)}>Change schedule</Button>}
        <Button kind="plain" disabled={running(job)} onClick={() => run(job, title)}>Run now</Button>
      </div>
    </li>
  );
  const order = Object.keys(KNOWN);
  const place = (job: Job) => (order.indexOf(job.id) + 1 || 99);
  const list = 'divide-y divide-line rounded-lg border border-line bg-light';
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Automations" intro="The work that happens by itself, for every brand. You rarely need this page. To make drafts for one brand, use Home." />
      {error && (
        <div role="alert" className="rounded-md bg-bad-soft px-4 py-3 text-sm leading-relaxed text-bad">
          <p className="font-semibold">The worker is not answering, so nothing runs by itself right now.</p>
          <p>Check that the worker is running and that WORKER_INTERNAL_URL on the dashboard points to it.</p>
          <Button kind="plain" className="mt-3" onClick={load}>Try again</Button>
        </div>
      )}
      {!jobs && !error && <Loading what="automations" />}
      {jobs && (
        <>
          <ul className={list}>{jobs.filter((j) => !TRIALS[j.id]).sort((a, b) => place(a) - place(b)).map((j) => row(j, KNOWN[j.id] ?? [j.name, '']))}</ul>
          {jobs.some((j) => TRIALS[j.id]) && (
            <section>
              <h2 className="text-lg font-semibold">Try the new drafting engine</h2>
              <p className="mb-3 mt-1 text-sm text-muted">These run only when you press the button.</p>
              <ul className={list}>{jobs.filter((j) => TRIALS[j.id]).map((j) => row(j, TRIALS[j.id], true))}</ul>
            </section>
          )}
        </>
      )}
      {editing && <ScheduleEditor id={editing.id} title={KNOWN[editing.id]?.[0] ?? editing.name} now={editing.schedule_text} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); toast({ text: 'Schedule saved.' }); await load(); }} />}
    </div>
  );
}
