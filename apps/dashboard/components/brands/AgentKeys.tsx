'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { Button, Field, INPUT, Panel } from '@/components/ui';
import { api } from '@/lib/api';
import { day } from '@/lib/when';

type Key = { id: string; name: string; lastUsedAt: string | null };

export default function AgentKeys() {
  const { ask, toast } = useShell();
  const [keys, setKeys] = useState<Key[]>([]);
  const [shown, setShown] = useState('');

  const load = useCallback(async () => {
    const reply = await api<Key[]>('/api/agent-keys');
    if (reply.ok) setKeys(reply.data);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const reply = await api<{ key: string }>('/api/agent-keys', { method: 'POST', body: { name: new FormData(form).get('name') } });
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    setShown(reply.data.key);
    form.reset();
    await load();
  }

  async function revoke(key: Key) {
    if (!(await ask({ title: `Revoke ${key.name}?`, text: 'The agent using it stops working at once. You can create a new key later.', yes: 'Revoke key', danger: true }))) return;
    const reply = await api(`/api/agent-keys/${key.id}`, { method: 'DELETE' });
    toast(reply.ok ? { text: 'Key revoked.' } : { text: reply.error, bad: true });
    await load();
  }

  return (
    <Panel id="agents" title="AI agents" intro="A key lets an agent of yours read results, suggest topics and write drafts for this brand. It can never approve or publish.">
      <div className="flex flex-col gap-4">
        {shown && (
          <div role="status" className="rounded-md bg-ok-soft p-3 text-sm">
            <p className="font-semibold text-ok">Copy this key now. It is not shown again.</p>
            <code className="mt-1 block break-all">{shown}</code>
            <Button kind="plain" className="mt-2" onClick={async () => { await navigator.clipboard.writeText(shown); toast({ text: 'Key copied.' }); }}>Copy key</Button>
          </div>
        )}
        {keys.length > 0 && (
          <ul className="flex flex-col divide-y divide-line border-y border-line">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
                <span><span className="font-medium">{k.name}</span> <span className="text-muted">{k.lastUsedAt ? `last used ${day(k.lastUsedAt)}` : 'never used'}</span></span>
                <Button kind="danger" onClick={() => revoke(k)}>Revoke</Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={create} className="flex flex-wrap items-end gap-3">
          <Field label="Name for a new key" className="w-full max-w-xs"><input name="name" required maxLength={60} placeholder="Research agent" className={INPUT} /></Field>
          <Button type="submit" kind="plain">Create key</Button>
        </form>
      </div>
    </Panel>
  );
}
