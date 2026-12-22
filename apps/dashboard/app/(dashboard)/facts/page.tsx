'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { FACT_KINDS } from '@/lib/fact-fields';

type Fact = { id: string; kind: string; statement: string; validUntil: string | null };

const INPUT = 'min-h-11 w-full rounded-md border border-dark/20 bg-white px-3 py-2 font-body text-sm text-dark';

export default function FactsPage() {
  const [facts, setFacts] = useState<Fact[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch('/api/facts');
    if (res.ok) setFacts(await res.json());
    else setMessage('Could not load the facts.');
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(true);
    const res = await fetch('/api/facts', {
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

  async function end(id: string) {
    const res = await fetch(`/api/facts/${id}`, { method: 'DELETE' });
    setMessage(res.ok ? 'Ended. New drafts will not use it.' : 'Could not end that fact.');
    await load();
  }

  const current = facts.filter((f) => !f.validUntil || new Date(f.validUntil) > new Date());

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-heading text-3xl text-primary">Facts</h1>
        <p className="mt-1 font-body text-sm text-muted">
          Prices, offers and results for the brand chosen in the header. The new engine will only state what is written here.
        </p>
      </div>
      <p role="status" className="min-h-5 font-body text-sm text-primary">{message}</p>

      <form onSubmit={add} className="grid gap-4 rounded-lg border border-line bg-light p-6 sm:grid-cols-2">
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Kind
          <select name="kind" className={INPUT}>
            {FACT_KINDS.map((k) => (
              <option key={k} value={k}>{k}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          About
          <input name="subject" maxLength={120} placeholder="The product or service" className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark sm:col-span-2">
          The fact, in words you are happy to publish
          <textarea name="statement" required maxLength={500} rows={2} className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Valid from
          <input name="validFrom" type="date" className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Valid until
          <input name="validUntil" type="date" className={INPUT} />
        </label>
        <label className="flex flex-col gap-1 font-body text-sm text-dark sm:col-span-2">
          Permission, needed for testimonials and results
          <input name="consentRef" maxLength={200} placeholder="Where the permission is recorded" className={INPUT} />
        </label>
        <div>
          <button disabled={busy} className="min-h-11 rounded-md bg-primary px-4 font-body text-sm font-medium text-white disabled:opacity-50">
            Add fact
          </button>
        </div>
      </form>

      {current.length === 0 ? (
        <p className="font-body text-sm text-muted">No facts yet. Add your prices first.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {current.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-light p-4">
              <span className="font-body text-sm text-dark">
                <span className="text-muted">{f.kind}: </span>
                {f.statement}
                {f.validUntil && <span className="text-muted"> (until {f.validUntil.slice(0, 10)})</span>}
              </span>
              <button type="button" onClick={() => end(f.id)} className="min-h-11 rounded-md bg-dark/10 px-3 font-body text-sm text-dark">
                End
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
