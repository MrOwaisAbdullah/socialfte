'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { TRUST } from '@/lib/source-fields';

type Source = {
  id: string; url: string; story: string | null; publisher: string | null; title: string | null;
  publishedAt: string | null; trust: string; status: string;
};

const INPUT = 'min-h-11 w-full rounded-md border border-dark/20 bg-white px-3 py-2 font-body text-sm text-dark';
const STATUS: Record<string, string> = { new: 'Waiting to be read (up to 30 minutes)', ok: 'Read', failed: 'Could not be read' };

export default function SourcesPage() {
  const [list, setList] = useState<Source[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/sources');
    if (res.ok) setList(await res.json());
    else setMessage('Could not load the sources.');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    const res = await fetch('/api/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(form).entries())),
    });
    setBusy(false);
    if (!res.ok) return setMessage((await res.json().catch(() => ({}))).error ?? 'Could not save.');
    setMessage('Saved.');
    form.reset();
    await load();
  }

  async function remove(id: string) {
    const res = await fetch(`/api/sources/${id}`, { method: 'DELETE' });
    setMessage(res.ok ? 'Removed.' : 'Could not remove it.');
    await load();
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-heading text-3xl text-primary">Sources</h1>
        <p className="mt-1 font-body text-sm text-muted">
          Pages that news and number posts rest on. A post needs one original, or two different sites on the same story.
          News older than 7 days is not used.
        </p>
      </div>
      <p role="status" className="min-h-5 font-body text-sm text-primary">{message}</p>

      <form onSubmit={add} className="grid gap-4 rounded-lg border border-line bg-light p-6 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-body text-sm text-dark sm:col-span-2">
          Web address
          <input name="url" type="url" required className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Story (give two reports of one event the same name)
          <input name="story" maxLength={120} className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          What it is
          <select name="trust" className={INPUT}>
            {Object.entries(TRUST).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Published on (only if the page does not say)
          <input name="publishedAt" type="date" className={INPUT} />
        </label>
        <div className="self-end">
          <button disabled={busy} className="min-h-11 rounded-md bg-primary px-4 font-body text-sm font-medium text-white disabled:opacity-50">
            Add source
          </button>
        </div>
      </form>

      {list.length === 0 ? (
        <p className="font-body text-sm text-muted">No sources yet. News and number posts are not planned without them.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {list.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-light p-4">
              <span className="min-w-0 font-body text-sm text-dark">
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-all text-primary underline">{s.title || s.url}</a>
                <span className="block text-muted">
                  {[s.publisher, s.publishedAt?.slice(0, 10) ?? (s.status === 'ok' ? 'no date, so it is not used' : null), s.story, STATUS[s.status] ?? s.status].filter(Boolean).join(' · ')}
                </span>
              </span>
              <button type="button" onClick={() => remove(s.id)} className="min-h-11 rounded-md bg-dark/10 px-3 font-body text-sm text-dark">Remove</button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
