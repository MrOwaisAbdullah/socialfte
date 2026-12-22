'use client';

import { FormEvent, useEffect, useState } from 'react';
import type { Item } from './DraftCard';
import { SURFACES } from '@/lib/design/tokens';

const INPUT = 'w-full rounded-md border border-dark/20 bg-white px-3 py-2 font-body text-sm text-dark';
// Layouts that can show the same words, so one can stand in for another.
const SWAPS = ['photo_hero', 'framed_product', 'shape_window', 'circle_window', 'split_panel', 'magazine', 'type_led'];
type Version = { version: number; by: string; createdAt: string };
type Photo = { id: string; piece: string | null; kind: string; rejectReason: string | null };

export default function EditPanel({ item, onSaved }: { item: Item; onSaved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [versions, setVersions] = useState<Version[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const fields = item.fields;

  useEffect(() => {
    fetch(`/api/posts/${item.id}/versions`).then((r) => (r.ok ? r.json() : [])).then(setVersions).catch(() => {});
    fetch('/api/assets').then((r) => (r.ok ? r.json() : [])).then((list) => setPhotos(Array.isArray(list) ? list : [])).catch(() => {});
  }, [item.id]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const before: Record<string, string> = {
      caption: item.caption, headline: String(fields?.headline ?? ''), support: String(fields?.support ?? ''),
      cta: String(fields?.cta ?? ''), surface: String(fields?.surface ?? ''), layout: item.layout ?? '', assetId: '',
    };
    const changes: Record<string, string> = {};
    for (const [key, value] of form.entries()) if (String(value) !== before[key]) changes[key] = String(value);
    if (Object.keys(changes).length === 0) return setMessage('Nothing changed.');
    setBusy(true);
    setMessage('Saving. A new image takes up to a minute.');
    const res = await fetch(`/api/posts/${item.id}/versions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...changes, contentHash: item.contentHash }),
    }).catch(() => null);
    const body = await res?.json().catch(() => null);
    setBusy(false);
    if (!res?.ok) return setMessage(body?.error ?? 'That did not work.');
    if (body?.warnings?.length) alert(`Saved. These numbers are in no confirmed fact, check them: ${body.warnings.join(', ')}`);
    onSaved();
  }

  async function restore(version: number) {
    setBusy(true);
    const res = await fetch(`/api/posts/${item.id}/versions`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ restore: version, contentHash: item.contentHash }),
    }).catch(() => null);
    setBusy(false);
    if (!res?.ok) return setMessage((await res?.json().catch(() => null))?.error ?? 'That did not work.');
    onSaved();
  }

  const text = (name: string, label: string, value: unknown) => value === undefined ? null : (
    <label className="flex flex-col gap-1 font-body text-sm text-dark">{label}
      <input name={name} defaultValue={String(value)} className={`${INPUT} min-h-11`} />
    </label>
  );
  return (
    <form onSubmit={save} className="flex flex-col gap-3 rounded-md bg-dark/5 p-3">
      <label className="flex flex-col gap-1 font-body text-sm text-dark">Caption
        <textarea name="caption" rows={5} defaultValue={item.caption} className={INPUT} />
      </label>
      {fields && (
        <>
          {text('headline', 'Words on the image: headline', fields.headline)}
          {text('support', 'Supporting line', fields.support)}
          {text('cta', 'Button', fields.cta)}
          <label className="flex flex-col gap-1 font-body text-sm text-dark">Background
            <select name="surface" defaultValue={String(fields.surface ?? '')} className={`${INPUT} min-h-11`}>
              {SURFACES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          {item.layout && SWAPS.includes(item.layout) && (
            <label className="flex flex-col gap-1 font-body text-sm text-dark">Layout
              <select name="layout" defaultValue={item.layout} className={`${INPUT} min-h-11`}>
                {SWAPS.map((s) => <option key={s} value={s}>{s.replace(/_/g, ' ')}</option>)}
              </select>
            </label>
          )}
          {'imageUrl' in fields && (
            <label className="flex flex-col gap-1 font-body text-sm text-dark">Photo
              <select name="assetId" defaultValue="" className={`${INPUT} min-h-11`}>
                <option value="">Keep this photo</option>
                {photos.filter((p) => p.kind === 'photo' && !p.rejectReason).map((p) => <option key={p.id} value={p.id}>{p.piece ?? p.id.slice(0, 8)}</option>)}
              </select>
            </label>
          )}
        </>
      )}
      <button disabled={busy} className="min-h-11 self-start rounded-md bg-primary px-4 font-body text-sm font-medium text-light disabled:opacity-50">Save</button>
      <p role="status" className="font-body text-sm text-dark">{message}</p>
      {versions.length > 1 && (
        <ul className="flex flex-col gap-1 font-body text-xs text-muted">
          {versions.map((v, i) => (
            <li key={v.version} className="flex items-center gap-2">
              Version {v.version} by {v.by}, {new Date(v.createdAt).toLocaleDateString('en-GB')}
              {i > 0 && (
                <button type="button" disabled={busy} onClick={() => restore(v.version)} className="min-h-11 px-2 text-primary underline">
                  Bring back
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
