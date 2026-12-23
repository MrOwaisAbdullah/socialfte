'use client';

import { FormEvent, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { Button, Field, INPUT } from '@/components/ui';
import { api } from '@/lib/api';
import { day } from '@/lib/when';
import type { Item } from './DraftCard';
import { layoutName, surfaceName } from '@/lib/design/names';
import { SURFACES } from '@/lib/design/tokens';

// Layouts that can show the same words, so one can stand in for another.
const SWAPS = [
  ['photo_hero', 'strips', 'framed_product', 'shape_window', 'circle_window', 'split_panel', 'magazine', 'tiles', 'poster', 'type_led'],
  ['checklist', 'bands'], ['comparison', 'versus'], ['myth_fact', 'myth_strike'], ['big_number', 'number_poster'],
  ['news_card', 'front_page'], ['quote_card', 'speech'],
];
const swapsFor = (layout: string | null) => SWAPS.find((group) => layout && group.includes(layout)) ?? [];
type Version = { version: number; by: string; createdAt: string };
type Photo = { id: string; piece: string | null; kind: string; rejectReason: string | null };

export default function EditPanel({ item, onSaved }: { item: Item; onSaved: () => Promise<void> }) {
  const { toast } = useShell();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [versions, setVersions] = useState<Version[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const fields = item.fields;

  useEffect(() => {
    api<Version[]>(`/api/posts/${item.id}/versions`, { brandId: item.brandId }).then((r) => r.ok && setVersions(r.data));
    api<Photo[]>('/api/assets', { brandId: item.brandId }).then((r) => r.ok && setPhotos(r.data));
  }, [item.id, item.brandId]);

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
    const reply = await api<{ warnings?: string[] }>(`/api/posts/${item.id}/versions`, {
      method: 'POST', brandId: item.brandId, body: { ...changes, contentHash: item.contentHash },
    });
    setBusy(false);
    if (!reply.ok) return setMessage(reply.error);
    const warnings = reply.data.warnings ?? [];
    toast(warnings.length ? { text: `Saved. No fact backs these numbers, so check them: ${warnings.join(', ')}`, bad: true } : { text: 'Saved.' });
    await onSaved();
  }

  async function restore(version: number) {
    setBusy(true);
    const reply = await api(`/api/posts/${item.id}/versions`, {
      method: 'POST', brandId: item.brandId, body: { restore: version, contentHash: item.contentHash },
    });
    setBusy(false);
    if (!reply.ok) return setMessage(reply.error);
    toast({ text: `Version ${version} is back.` });
    await onSaved();
  }

  const text = (name: string, label: string, value: unknown) => value === undefined ? null : (
    <Field label={label}>
      <input name={name} defaultValue={String(value)} className={INPUT} />
    </Field>
  );
  return (
    <form onSubmit={save} className="flex flex-col gap-4 rounded-md bg-canvas p-4">
      <Field label="Caption">
        <textarea name="caption" rows={5} defaultValue={item.caption} className={INPUT} />
      </Field>
      {fields && (
        <>
          {text('headline', 'Words on the image: headline', fields.headline)}
          {text('support', 'Supporting line', fields.support)}
          {text('cta', 'Button', fields.cta)}
          <Field label="Background">
            <select name="surface" defaultValue={String(fields.surface ?? '')} className={INPUT}>
              {SURFACES.map((s) => <option key={s} value={s}>{surfaceName(s)}</option>)}
            </select>
          </Field>
          {item.layout && swapsFor(item.layout).length > 0 && (
            <Field label="Layout">
              <select name="layout" defaultValue={item.layout} className={INPUT}>
                {swapsFor(item.layout).map((s) => <option key={s} value={s}>{layoutName(s)}</option>)}
              </select>
            </Field>
          )}
          {'imageUrl' in fields && (
            <Field label="Photo">
              <select name="assetId" defaultValue="" className={INPUT}>
                <option value="">Keep this photo</option>
                {photos.filter((p) => p.kind === 'photo' && !p.rejectReason).map((p) => <option key={p.id} value={p.id}>{p.piece ?? p.id.slice(0, 8)}</option>)}
              </select>
            </Field>
          )}
        </>
      )}
      <Button type="submit" busy={busy} className="self-start">Save changes</Button>
      <p role="status" className="font-body text-sm text-dark">{message}</p>
      {versions.length > 1 && (
        <ul className="flex flex-col gap-1 font-body text-xs text-muted">
          {versions.map((v, i) => (
            <li key={v.version} className="flex items-center gap-2">
              Version {v.version} by {v.by}, {day(v.createdAt)}
              {i > 0 && (
                <Button kind="quiet" disabled={busy} onClick={() => restore(v.version)}>Bring back</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
