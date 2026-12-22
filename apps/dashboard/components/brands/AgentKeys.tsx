'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';

type Key = { id: string; name: string; lastUsedAt: string | null };

export default function AgentKeys() {
  const [keys, setKeys] = useState<Key[]>([]);
  const [shown, setShown] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const res = await fetch('/api/agent-keys');
    if (res.ok) setKeys(await res.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const res = await fetch('/api/agent-keys', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: new FormData(form).get('name') }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error ?? 'Could not create the key.');
    setError('');
    setShown(data.key);
    form.reset();
    await load();
  }

  async function revoke(id: string) {
    const res = await fetch(`/api/agent-keys/${id}`, { method: 'DELETE' });
    setError(res.ok ? '' : 'Could not revoke the key.');
    await load();
  }

  return (
    <section className="flex flex-col gap-4 rounded-lg border border-line bg-light p-6">
      <h2 className="font-heading text-xl text-dark">Agent keys</h2>
      <p className="font-body text-sm text-muted">
        For AI agents working on this brand. A key can read results, propose briefs and write drafts. It cannot approve or
        publish.
      </p>
      {shown && (
        <p role="status" className="break-all rounded-md bg-white p-3 font-body text-sm text-dark">
          Copy this key now, it is not shown again: <code>{shown}</code>
        </p>
      )}
      {error && <p role="alert" className="font-body text-sm text-red-600">{error}</p>}
      <ul className="flex flex-col gap-2">
        {keys.map((k) => (
          <li key={k.id} className="flex flex-wrap items-center gap-3 font-body text-sm text-dark">
            {k.name}
            <span className="text-muted">
              {k.lastUsedAt ? `last used ${new Date(k.lastUsedAt).toLocaleDateString()}` : 'never used'}
            </span>
            <button type="button" onClick={() => revoke(k.id)} className="min-h-11 rounded-md bg-dark/10 px-3">
              Revoke
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={create} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Key name
          <input name="name" required maxLength={60} className="min-h-11 rounded-md border border-dark/20 bg-white px-3" />
        </label>
        <button className="min-h-11 rounded-md bg-primary px-4 font-body text-sm font-medium text-white">Create key</button>
      </form>
    </section>
  );
}
