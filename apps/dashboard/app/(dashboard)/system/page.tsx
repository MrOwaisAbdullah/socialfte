'use client';

// Settings of the whole installation, for every brand.
import { useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { FormSkeleton } from '@/components/Skeleton';
import { Button, Check, Field, INPUT, PageHead, Panel, Problem } from '@/components/ui';
import { api } from '@/lib/api';

type Values = Record<string, string | number | boolean>;
type System = { values: Values; defaults: Values; saved: string[]; suggested: string[] };

const MODELS = [
  ['MODEL_CAPTION', 'Writing', 'Captions, headlines and reel scripts.'],
  ['MODEL_JUDGEMENT', 'Planning', 'Picks topics and ranks headlines.'],
  ['MODEL_VISION', 'Looking at pictures', 'Reviews designs and describes your photos.'],
];

export default function SystemPage() {
  const { toast } = useShell();
  const [system, setSystem] = useState<System | null>(null);
  const [edits, setEdits] = useState<Values>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const reply = await api<System>('/api/system');
    if (!reply.ok) return setError(reply.error);
    setError('');
    setSystem(reply.data);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function save(changes: Record<string, unknown>) {
    setBusy(true);
    const reply = await api<System>('/api/system', { method: 'PUT', body: changes });
    setBusy(false);
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    setSystem(reply.data);
    setEdits({});
    toast({ text: 'Saved.' });
  }

  if (error) return <Problem>{error}</Problem>;
  if (!system) return <FormSkeleton what="the settings" />;
  const value = (name: string) => edits[name] ?? system.values[name];
  const set = (name: string, next: string | number | boolean) => setEdits((now) => ({ ...now, [name]: next }));
  const number = (name: string, label: string, hint: string) => (
    <Field label={label} hint={hint} className="max-w-xs">
      <input type="number" min={0} value={String(value(name))} onChange={(e) => set(name, Number(e.target.value))} className={INPUT} />
    </Field>
  );
  const changed = Object.keys(edits).filter((name) => edits[name] !== system.values[name]);

  return (
    <div className="flex flex-col gap-6">
      <PageHead title="System" intro="These apply to every brand and take effect at once. Keys and passwords stay on the server." />
      <Panel title="AI models" intro="Type any model name from openrouter.ai. It is checked before it is saved.">
        <datalist id="models">{system.suggested.map((m) => <option key={m} value={m} />)}</datalist>
        <div className="grid gap-4 sm:grid-cols-2">
          {MODELS.map(([name, label, hint]) => (
            <Field key={name} label={label} hint={hint}>
              <input list="models" value={String(value(name))} onChange={(e) => set(name, e.target.value)} spellCheck={false} className={INPUT} />
            </Field>
          ))}
        </div>
      </Panel>
      <Panel title="Publishing and limits">
        <div className="flex flex-col gap-4">
          <Check label="Pause all publishing" hint="Nothing goes out for any brand. Drafts are still made." checked={Boolean(value('PUBLISH_PAUSED'))} onChange={(e) => set('PUBLISH_PAUSED', e.target.checked)} />
          {number('CLOUDFLARE_IMAGES_PER_DAY', 'AI backgrounds a day', 'The free Cloudflare allowance covers about 40.')}
          {number('NOTIFY_REVIEW_BATCH_LIMIT', 'Posts in one review message', 'How many new drafts Discord is told about at once.')}
        </div>
      </Panel>
      <div className="flex flex-wrap gap-3">
        <Button busy={busy} disabled={!changed.length} onClick={() => save(Object.fromEntries(changed.map((name) => [name, edits[name]])))}>Save changes</Button>
        {system.saved.length > 0 && <Button kind="plain" disabled={busy} onClick={() => save(Object.fromEntries(system.saved.map((name) => [name, null])))}>Go back to the server&apos;s values</Button>}
      </div>
    </div>
  );
}
