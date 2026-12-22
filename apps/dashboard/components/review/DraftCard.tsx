'use client';

import { useState } from 'react';
import Preview from './Preview';
import EditPanel from './EditPanel';
import { REJECT_REASONS } from '@/lib/reasons';

export type Item = {
  id: string; brandId: string; brandName: string; timezone: string; platform: string; format: string; state: string;
  caption: string; images: string[]; scheduledAt: string | null; error: string | null; isTest: boolean; aiImage: boolean;
  topic: string; reason: string; claims: { text: string; fact: string | null; kind: string | null }[];
  video: string | null;
  sources: { url: string; publisher: string; date: string }[]; reviewRole: string | null;
  note: { note?: string; score?: number } | null; layout: string | null; fields: Record<string, unknown> | null;
  version: number | null; contentHash: string;
};

const BUTTON = 'min-h-11 rounded-md px-4 font-body text-sm font-medium disabled:opacity-50';
const INPUT = 'min-h-11 rounded-md border border-dark/20 bg-white px-3 font-body text-sm text-dark';

export default function DraftCard({ item, showBrand, onDone }: { item: Item; showBrand: boolean; onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [when, setWhen] = useState('');
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [reviewer, setReviewer] = useState('');

  async function act(action: string, extra: Record<string, unknown> = {}) {
    setBusy(true);
    const res = await fetch(`/api/review/${item.id}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, brandId: item.brandId, contentHash: item.contentHash, ...extra }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setMessage((await res?.json().catch(() => null))?.error ?? 'That did not work.');
    onDone();
  }

  const [asked, setAsked] = useState(false);
  async function again() {
    setAsked(true);
    const res = await fetch(`/api/posts/${item.id}/again`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ brandId: item.brandId }),
    }).catch(() => null);
    if (res?.ok) return;
    setAsked(false);
    setMessage((await res?.json().catch(() => null))?.error ?? 'That did not work.');
  }

  const sendAt = item.scheduledAt && new Date(item.scheduledAt).toLocaleString('en-GB', { timeZone: item.timezone });
  return (
    <article className="flex flex-col gap-3 rounded-lg border border-dark/10 bg-light p-4">
      <header className="flex flex-wrap items-center gap-2 font-body text-sm">
        {showBrand && <strong className="text-dark">{item.brandName}</strong>}
        <span className="capitalize text-dark">{item.platform.replace('_', ' ')} · {item.format}</span>
        {item.isTest && <span className="rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Test draft</span>}
        {item.aiImage && <span className="rounded bg-violet-100 px-2 py-0.5 text-xs text-violet-800">AI image</span>}
        {item.version && <span className="ml-auto text-xs text-muted">Version {item.version}</span>}
      </header>
      {item.topic && <p className="font-body text-sm text-dark"><strong>{item.topic}.</strong> <span className="text-muted">{item.reason}</span></p>}
      <Preview images={item.images} platform={item.platform} />
      {item.format === 'reel' && (item.video
        ? <video src={item.video} controls playsInline preload="none" poster={item.images[0]} className="mx-auto w-full max-w-xs rounded-md" />
        : <p className="font-body text-sm text-muted">The video is still rendering.</p>)}
      <p className="whitespace-pre-wrap font-body text-sm text-dark">{item.caption}</p>
      {item.claims.length > 0 && (
        <details className="font-body text-sm text-dark" open>
          <summary className="min-h-11 cursor-pointer py-2">Claims to check ({item.claims.length})</summary>
          <ul className="flex flex-col gap-2">
            {item.claims.map((claim) => (
              <li key={claim.text} className="rounded bg-dark/5 p-2">
                “{claim.text}”<br />
                <span className="text-muted">{claim.fact ? `From your ${claim.kind} fact: ${claim.fact}` : 'No fact on record. Check this yourself.'}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {item.sources.length > 0 && (
        <ul className="font-body text-sm text-dark">
          {item.sources.map((source) => (
            <li key={source.url}>
              <a href={source.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center text-primary underline">
                Source: {source.publisher}, {source.date}
              </a>
            </li>
          ))}
        </ul>
      )}
      {item.reviewRole && item.state === 'review' && (
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          Needs {item.reviewRole}. Name and role of who is approving
          <input value={reviewer} onChange={(e) => setReviewer(e.target.value)} className="min-h-11 rounded-md border border-dark/20 bg-white px-3" />
        </label>
      )}
      {item.note?.note && <p className="font-body text-xs text-muted">Image check: {item.note.note} ({item.note.score?.toFixed(1)} of 5)</p>}
      {item.error && <p className="font-body text-sm text-red-700">{item.error}</p>}
      {item.state === 'approved' && sendAt && <p className="font-body text-sm text-dark">Goes out {sendAt} ({item.timezone}).</p>}
      {message && <p role="alert" className="font-body text-sm text-red-700">{message}</p>}

      {item.state === 'review' && !item.isTest && (
        <div className="flex flex-col gap-2 border-t border-dark/10 pt-3">
          <div className="flex flex-wrap items-end gap-2">
            <button disabled={busy} onClick={() => act('approve', { when: 'now', reviewerRole: reviewer })} className={`${BUTTON} bg-green-700 text-white`}>Publish now</button>
            <label className="flex flex-col font-body text-xs text-muted">
              Or choose a time (this device’s clock)
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={INPUT} />
            </label>
            <button disabled={busy || !when} onClick={() => act('approve', { when: new Date(when).toISOString(), reviewerRole: reviewer })} className={`${BUTTON} bg-primary text-light`}>Schedule</button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for rejecting" className={INPUT}>
              <option value="">Reason for rejecting…</option>
              {Object.entries(REJECT_REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
            <button disabled={busy || !reason} onClick={() => act('reject', { reasonCode: reason })} className={`${BUTTON} bg-red-700 text-white`}>Reject</button>
          </div>
        </div>
      )}
      {item.state === 'publish_unknown' && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-body text-sm text-dark">Look on {item.platform.replace('_', ' ')}. Is it there?</span>
          <button disabled={busy} onClick={() => act('live')} className={`${BUTTON} bg-green-700 text-white`}>It is live</button>
          <button disabled={busy} onClick={() => act('not_live')} className={`${BUTTON} bg-dark/10 text-dark`}>Not live, send again</button>
        </div>
      )}
      {item.state === 'approved' && (
        <button disabled={busy} onClick={() => act('undo')} className={`${BUTTON} self-start bg-dark/10 text-dark`}>Undo approval</button>
      )}
      {['review', 'failed'].includes(item.state) && (
        <>
          {item.state === 'review' && item.version && item.layout && (
            <button disabled={busy || asked} onClick={again} className={`${BUTTON} self-start bg-dark/10 text-dark`}>
              {asked ? 'A fresh one will appear in a few minutes' : 'Make another one'}
            </button>
          )}
          <button onClick={() => setEditing(!editing)} aria-expanded={editing} className={`${BUTTON} self-start bg-dark/10 text-dark`}>
            {editing ? 'Close editing' : 'Edit'}
          </button>
          {editing && <EditPanel item={item} onSaved={onDone} />}
        </>
      )}
    </article>
  );
}
