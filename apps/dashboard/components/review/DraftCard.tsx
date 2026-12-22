'use client';

import Link from 'next/link';
import { useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { Button, Field, INPUT, StateTag, Tag } from '@/components/ui';
import { api } from '@/lib/api';
import { formatName, platformName } from '@/lib/platforms';
import { REJECT_REASONS } from '@/lib/reasons';
import { when } from '@/lib/when';
import { fromZone } from '@/lib/zone';
import EditPanel from './EditPanel';
import { Player } from '@/components/Thumb';
import Preview from './Preview';

export type Item = {
  id: string; brandId: string; brandName: string; timezone: string; platform: string; format: string; state: string;
  caption: string; images: string[]; scheduledAt: string | null; error: string | null; isTest: boolean; aiImage: boolean;
  topic: string; reason: string; claims: { text: string; fact: string | null; kind: string | null }[];
  video: string | null;
  sources: { url: string; publisher: string; date: string }[]; reviewRole: string | null;
  note: { note?: string; score?: number } | null; layout: string | null; fields: Record<string, unknown> | null;
  version: number | null; contentHash: string;
};

type Open = 'time' | 'reject' | 'edit' | null;

/** The caption as it will read, with the tags at the end set back from the words. */
function Caption({ text }: { text: string }) {
  const [, words, tags] = /^([\s\S]*?)((?:\s*#[^\s#]+)*)\s*$/.exec(text) ?? [null, text, ''];
  return (
    <div className="max-w-prose text-[15px]">
      <p className="whitespace-pre-wrap">{words || 'No caption'}</p>
      {tags && <p className="mt-3 text-sm text-muted">{tags.trim()}</p>}
    </div>
  );
}

export default function DraftCard({ item, showBrand, onDone }: { item: Item; showBrand: boolean; onDone: () => Promise<void> }) {
  const { toast, brands } = useShell();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [time, setTime] = useState('');
  const [open, setOpen] = useState<Open>(null);
  const [reviewer, setReviewer] = useState('');
  const [asked, setAsked] = useState(false);
  const toggle = (which: Open) => setOpen(open === which ? null : which);

  const send = (action: string, extra: Record<string, unknown> = {}) => api(`/api/review/${item.id}`, {
    method: 'POST', brandId: item.brandId, body: { action, brandId: item.brandId, contentHash: item.contentHash, ...extra },
  });

  async function act(action: string, said: string, extra: Record<string, unknown> = {}) {
    setBusy(action + (extra.when ?? ''));
    setError('');
    const reply = await send(action, extra);
    setBusy('');
    if (!reply.ok) return setError(reply.error);
    toast({
      text: said,
      action: action === 'approve' ? { label: 'Undo', run: async () => {
        const undone = await send('undo');
        toast(undone.ok ? { text: 'Taken back. It is waiting for review again.' } : { text: undone.error, bad: true });
        await onDone();
      } } : undefined,
    });
    await onDone();
  }

  function approve(at: Date | null) {
    if (item.reviewRole && !reviewer.trim()) return setError(`Write who is approving. This topic needs ${item.reviewRole}.`);
    act('approve', at ? `Approved. It goes out ${when(at.toISOString(), item.timezone)}.` : 'Approved. It goes out in a few minutes.',
      { when: at ? at.toISOString() : 'now', reviewerRole: reviewer });
  }

  async function again() {
    setAsked(true);
    const reply = await api(`/api/posts/${item.id}/again`, { method: 'POST', brandId: item.brandId, body: { brandId: item.brandId } });
    if (reply.ok) return toast({ text: 'Making another version. It appears here in a few minutes.' });
    setAsked(false);
    setError(reply.error);
  }

  // The plan already gave most drafts a day. One that has passed is no use.
  const planned = item.scheduledAt && new Date(item.scheduledAt).getTime() > Date.now() + 60_000 ? new Date(item.scheduledAt) : null;
  const decide = (item.state === 'review' || item.state === 'failed') && !item.isTest;
  // The first brand can also have its keys on the worker, which this page cannot see.
  const connected = brands.find((b) => b.id === item.brandId)?.accounts.some((a) => a.platform === item.platform);
  const unbacked = item.claims.filter((c) => !c.fact).length;

  return (
    <article id={item.id} aria-label={item.topic || 'Draft'} className="grid scroll-mt-20 gap-5 rounded-xl border border-line bg-light p-4 sm:p-6 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:gap-8">
      <div className="flex flex-col gap-3">
        {item.format === 'reel' && item.video
          ? <Player url={item.video} />
          : <Preview images={item.images} platform={item.platform} />}
        {item.format === 'reel' && !item.video && <p className="text-sm text-muted">The video is still being made. This is its cover.</p>}
      </div>

      <div className="flex min-w-0 flex-col gap-4 text-sm leading-relaxed text-dark">
        <header className="flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2 text-muted">
            {showBrand && <strong className="text-dark">{item.brandName}</strong>}
            <span>{formatName(item.format)} for {platformName(item.platform)}</span>
            {item.state !== 'review' && <StateTag state={item.state} />}
            {item.isTest && <Tag tone="info">Test, cannot be published</Tag>}
            {item.aiImage && <Tag>AI background</Tag>}
          </div>
          {item.topic && <h2 className="text-lg font-semibold leading-snug">{item.topic}</h2>}
          {item.reason && <p className="text-muted">{item.reason}</p>}
        </header>

        <Caption text={item.caption} />

        {item.claims.length > 0 && (
          <details open={unbacked > 0} className="rounded-md border border-line">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 font-medium">
              {unbacked ? `${unbacked} of ${item.claims.length} ${item.claims.length === 1 ? 'claim' : 'claims'} without a fact behind it` : item.claims.length === 1 ? 'The one claim matches your facts' : `All ${item.claims.length} claims match your facts`}
            </summary>
            <ul className="flex flex-col gap-3 border-t border-line p-3">
              {item.claims.map((claim) => (
                <li key={claim.text}>
                  “{claim.text}”
                  <span className={`block ${claim.fact ? 'text-muted' : 'text-bad'}`}>{claim.fact ? `Your fact: ${claim.fact}` : 'Check this yourself before approving.'}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {item.sources.length > 0 && (
          <ul>
            {item.sources.map((source) => (
              <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-accent underline underline-offset-4">Read the source: {source.publisher}, {source.date}</a></li>
            ))}
          </ul>
        )}
        {item.error && <p className="rounded-md bg-bad-soft px-3 py-2 text-bad">{item.state === 'failed' ? 'It could not be sent: ' : ''}{item.error}</p>}
        {item.state === 'approved' && item.scheduledAt && <p className="font-semibold">Goes out {when(item.scheduledAt, item.timezone)}</p>}

        {decide && (
          <div className="flex flex-col gap-3 border-t border-line pt-4">
            {!connected && <p className="rounded-md bg-warn-soft px-3 py-2 text-warn">{platformName(item.platform)} is not connected in Brand settings, so this post may fail to go out. <Link href="/brand#accounts" className="font-semibold underline">Connect it</Link></p>}
            {item.reviewRole && (
              <Field label={`Approved by (this topic needs ${item.reviewRole})`}>
                <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} placeholder="Name and role" className={INPUT} />
              </Field>
            )}
            <div className="flex flex-wrap gap-2">
              {planned
                ? <Button kind="good" busy={busy.startsWith('approve')} onClick={() => approve(planned)}>Approve for {when(planned.toISOString(), item.timezone)}</Button>
                : <Button kind="good" busy={busy.startsWith('approve')} onClick={() => approve(null)}>{item.state === 'failed' ? 'Send again now' : 'Approve and publish now'}</Button>}
              <Button kind="danger" disabled={!!busy} aria-expanded={open === 'reject'} onClick={() => toggle('reject')}>Reject</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button kind="plain" disabled={!!busy} aria-expanded={open === 'time'} onClick={() => toggle('time')}>Choose another time</Button>
              <Button kind="plain" aria-expanded={open === 'edit'} onClick={() => toggle('edit')}>Edit</Button>
              {item.state === 'review' && item.version && item.layout && <Button kind="plain" disabled={!!busy || asked} onClick={again}>{asked ? 'Making another version' : 'Make another version'}</Button>}
            </div>
            {open === 'time' && (
              <form className="flex flex-wrap items-end gap-2 rounded-md bg-canvas p-3" onSubmit={(e) => { e.preventDefault(); approve(fromZone(time.slice(0, 10), time.slice(11, 16), item.timezone)); }}>
                <Field label="Day and time" hint={`${item.timezone.replace('_', ' ')} time`}>
                  <input type="datetime-local" required value={time} onChange={(e) => setTime(e.target.value)} className={INPUT} />
                </Field>
                <div className="flex flex-wrap gap-2 pb-[1.4rem]">
                  <Button type="submit" busy={busy.startsWith('approve')}>Approve for this time</Button>
                  {planned && <Button kind="plain" disabled={!!busy} onClick={() => approve(null)}>Publish now instead</Button>}
                </div>
              </form>
            )}
            {open === 'reject' && (
              <fieldset className="rounded-md bg-canvas p-3">
                <legend className="float-left mb-2 w-full font-medium">What is wrong with it? This helps the next drafts.</legend>
                <div className="clear-left flex flex-wrap gap-2">
                  {Object.entries(REJECT_REASONS).map(([code, label]) => <Button key={code} kind="plain" disabled={!!busy} onClick={() => act('reject', 'Rejected.', { reasonCode: code })}>{label}</Button>)}
                </div>
              </fieldset>
            )}
          </div>
        )}
        {item.isTest && item.state === 'review' && <div><Button kind="plain" aria-expanded={open === 'edit'} onClick={() => toggle('edit')}>Edit</Button></div>}
        {item.state === 'publish_unknown' && (
          <div className="flex flex-col gap-2 border-t border-line pt-4">
            <p>{platformName(item.platform)} never confirmed this post. Open the app and look. Is it there?</p>
            <div className="flex flex-wrap gap-2">
              <Button kind="good" busy={busy === 'live'} onClick={() => act('live', 'Marked as published.')}>Yes, it is live</Button>
              <Button kind="plain" busy={busy === 'not_live'} onClick={() => act('not_live', 'It will be sent again.')}>No, send it again</Button>
            </div>
          </div>
        )}
        {item.state === 'approved' && <div><Button kind="plain" busy={busy === 'undo'} onClick={() => act('undo', 'Taken back. It is waiting for review again.')}>Take back approval</Button></div>}
        {error && <p role="alert" className="text-bad">{error}</p>}
        {open === 'edit' && <EditPanel item={item} onSaved={onDone} />}
      </div>
    </article>
  );
}
