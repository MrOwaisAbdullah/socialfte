'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { RowsSkeleton } from '@/components/Skeleton';
import { Button, Dialog, Empty, Field, INPUT, PageHead, Problem, Tag, type Tone } from '@/components/ui';
import { api } from '@/lib/api';
import { TRUST } from '@/lib/source-fields';
import { day } from '@/lib/when';

type Source = { id: string; url: string; story: string | null; publisher: string | null; title: string | null; publishedAt: string | null; trust: string; status: string };

function state(s: Source): [Tone, string] {
  if (s.status === 'new') return ['info', 'Being read, up to 30 minutes'];
  if (s.status === 'failed') return ['bad', 'Could not be read'];
  if (!s.publishedAt) return ['bad', 'No date, so not used'];
  return ['ok', 'Ready'];
}

export default function SourcesPage() {
  const { ask, toast } = useShell();
  const [list, setList] = useState<Source[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const reply = await api<Source[]>('/api/sources');
    if (reply.ok) setList(reply.data);
    else setError(reply.error);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    setBusy(true);
    const reply = await api('/api/sources', { method: 'POST', body });
    setBusy(false);
    if (!reply.ok) return setProblem(reply.error);
    setAdding(false);
    toast({ text: 'Source added. It is read within 30 minutes.' });
    await load();
  }

  async function remove(source: Source) {
    if (!(await ask({ title: 'Remove this source?', text: 'New drafts will not use it.', yes: 'Remove source', danger: true }))) return;
    const reply = await api(`/api/sources/${source.id}`, { method: 'DELETE' });
    toast(reply.ok ? { text: 'Source removed.' } : { text: reply.error, bad: true });
    await load();
  }

  const open = () => { setProblem(''); setAdding(true); };
  return (
    <div className="flex flex-col gap-5">
      <PageHead title="News sources" intro="Only needed for posts about news or statistics. Such a post needs one original, or two different sites telling the same story. News older than 7 days is not used." action={<Button onClick={open}>Add a source</Button>} />
      {error && <Problem>{error}</Problem>}
      {!list && !error && <RowsSkeleton what="sources" count={3} />}
      {list?.length === 0 && <Empty title="No sources yet" action={<Button kind="plain" onClick={open}>Add a web page</Button>}>Most brands do not need any. Without them, no news or statistics posts are planned.</Empty>}
      {list && list.length > 0 && (
        <ul className="divide-y divide-line rounded-xl border border-line bg-light">
          {list.map((s) => {
            const [tone, text] = state(s);
            return (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <span className="min-w-0 flex-1 basis-60">
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-words font-medium text-accent underline underline-offset-4">{s.title || s.url}</a>
                  <span className="mt-1 flex flex-wrap items-center gap-2 text-muted"><Tag tone={tone}>{text}</Tag>{[s.publisher, day(s.publishedAt), s.story && `Story: ${s.story}`].filter(Boolean).join(', ')}</span>
                </span>
                <Button kind="plain" onClick={() => remove(s)}>Remove</Button>
              </li>
            );
          })}
        </ul>
      )}
      {adding && (
        <Dialog title="Add a source" onClose={() => setAdding(false)}>
          <form onSubmit={add} className="flex flex-col gap-4">
            <Field label="Web address"><input name="url" type="url" required placeholder="https://" className={INPUT} /></Field>
            <Field label="What is it?"><select name="trust" className={INPUT}>{Object.entries(TRUST).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
            <Field label="Story name (optional)" hint="Give two reports of one event the same name"><input name="story" maxLength={120} className={INPUT} /></Field>
            <Field label="Published on (optional)" hint="Only if the page does not say"><input name="publishedAt" type="date" className={INPUT} /></Field>
            {problem && <p role="alert" className="text-sm text-bad">{problem}</p>}
            <Button type="submit" busy={busy}>Add source</Button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
