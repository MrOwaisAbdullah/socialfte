'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { useShell } from '@/components/shell/Shell';
import Thumb from '@/components/Thumb';
import { TilesSkeleton } from '@/components/Skeleton';
import { Button, Dialog, Empty, Loading, PageHead, Problem, Tag } from '@/components/ui';
import { api } from '@/lib/api';
import { MAX_CLIP_MB } from '@/lib/upload-limits';
import { PHOTOS_NEEDED } from '@/lib/setup-steps';

type Asset = {
  id: string; url: string; piece: string | null; hasPeople?: boolean | null; consent?: boolean; description?: string | null;
  kind: string; rejectReason: string | null; timesUsed: number; createdAt: string;
};
type Sending = { key: number; name: string; error?: string };
let counter = 0;

export default function PhotosPage() {
  const { brand, ask, toast, reload } = useShell();
  const [assets, setAssets] = useState<Asset[] | null>(null);
  const [error, setError] = useState('');
  const [sending, setSending] = useState<Sending[]>([]);
  const [over, setOver] = useState(false);
  const [opened, setOpened] = useState<Asset | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const line = useRef<Promise<void>>(Promise.resolve()); // uploads go one after another

  const load = useCallback(async () => {
    const reply = await api<Asset[]>('/api/assets');
    if (reply.ok) setAssets(reply.data);
    else setError(reply.error);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  function upload(files: File[]) {
    const list = files.map((file) => ({ file, key: ++counter }));
    setSending((now) => [...now.filter((s) => !s.error), ...list.map(({ file, key }) => ({ key, name: file.name }))]);
    line.current = line.current.then(async () => {
      for (const { file, key } of list) {
        const body = new FormData();
        body.append('file', file);
        // Said before sending: a file this large is refused on the way, without a reason.
        const reply = file.size > MAX_CLIP_MB * 1024 * 1024
          ? { ok: false as const, error: `It is ${Math.round(file.size / 1024 / 1024)} MB. The limit is ${MAX_CLIP_MB} MB. Make it shorter or export it smaller.` }
          : await api('/api/assets/upload', { method: 'POST', body });
        setSending((now) => (reply.ok ? now.filter((s) => s.key !== key) : now.map((s) => (s.key === key ? { ...s, error: reply.error } : s))));
      }
      await Promise.all([load(), reload()]);
    });
  }

  async function consent(asset: Asset, value: boolean) {
    const reply = await api(`/api/assets/${asset.id}`, { method: 'PATCH', body: { consent: value } });
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    setOpened({ ...asset, consent: value });
    toast({ text: value ? 'Permission noted.' : 'Permission removed. New drafts will not use it.' });
    await load();
  }

  async function remove(ids: string[]) {
    const n = ids.length;
    if (!(await ask({ title: n === 1 ? 'Delete this file?' : `Delete ${n} files?`, text: 'This cannot be undone. Posts already made with it keep their picture.', yes: 'Delete', danger: true }))) return;
    setBusy(true);
    const reply = await api('/api/assets/bulk-delete', { method: 'POST', body: { ids } });
    setBusy(false);
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    toast({ text: n === 1 ? 'Deleted.' : `${n} files deleted.` });
    setOpened(null);
    setPicked(null);
    await Promise.all([load(), reload()]);
  }

  const toggle = (id: string) => setPicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });
  const needsConsent = (a: Asset) => Boolean(a.hasPeople && !a.consent);
  const waiting = sending.filter((s) => !s.error).length;
  const failed = sending.filter((s) => s.error);

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="Photos and videos" intro={`Posts for ${brand.name} are built around these. Clear, bright photos of one thing work best.`}
        action={assets && assets.length > 0 && <Button kind="plain" onClick={() => setPicked(picked ? null : new Set())}>{picked ? 'Stop selecting' : 'Select several'}</Button>} />

      <div onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
        onDrop={(e) => { e.preventDefault(); setOver(false); if (e.dataTransfer.files.length) upload([...e.dataTransfer.files]); }}
        className={`flex flex-wrap items-center gap-x-5 gap-y-3 rounded-xl border-2 border-dashed p-5 ${over ? 'border-accent bg-info-soft' : 'border-dark/25 bg-light'}`}>
        <Button onClick={() => input.current?.click()}><Upload aria-hidden size={16} />Add photos or videos</Button>
        <p className="text-sm text-muted">Or drop them here. JPG, PNG, WebP or AVIF up to 25 MB, videos up to {MAX_CLIP_MB} MB.</p>
        <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/avif,video/mp4,video/quicktime,video/webm" multiple hidden onChange={(e) => { if (e.target.files?.length) upload([...e.target.files]); e.target.value = ''; }} />
      </div>
      <div aria-live="polite" className="flex flex-col gap-2 empty:hidden">
        {waiting > 0 && <Loading what={`${waiting} ${waiting === 1 ? 'file' : 'files'} onto the server`} />}
        {failed.map((s) => <p key={s.key} className="rounded-md bg-bad-soft px-4 py-2 text-sm text-bad">{s.name} was not added. {s.error}</p>)}
      </div>

      {picked && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-dark/25 bg-light p-3 text-sm lg:top-2">
          <span className="mr-auto font-semibold">{picked.size} selected</span>
          <Button kind="danger" busy={busy} disabled={!picked.size} onClick={() => remove([...picked])}>Delete</Button>
        </div>
      )}
      {error && <Problem>{error}</Problem>}
      {!assets && !error && <TilesSkeleton what="photos" shape="aspect-square" />}
      {assets?.length === 0 && waiting === 0 && <Empty title="No photos yet">Add at least {PHOTOS_NEEDED} to start. Each photo is used again only after 10 other posts, so more photos mean more variety.</Empty>}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {assets?.map((asset) => (
          <li key={asset.id} className="min-w-0">
            <button type="button" onClick={() => (picked ? toggle(asset.id) : setOpened(asset))} aria-pressed={picked ? picked.has(asset.id) : undefined}
              className={`flex h-full w-full flex-col overflow-hidden rounded-xl border bg-light pb-3 text-left hover:border-dark/50 ${picked?.has(asset.id) ? 'border-dark ring-2 ring-dark' : 'border-line'}`}>
              <Thumb url={asset.url} className="aspect-square w-full !rounded-none" />
              <span className="mt-2.5 truncate px-3 text-sm font-medium first-letter:uppercase">{asset.piece || (asset.kind === 'clip' ? 'Video' : 'Not looked at yet')}</span>
              <span className="mt-0.5 flex flex-wrap items-center gap-2 px-3 text-xs text-muted">
                {asset.rejectReason ? <Tag tone="bad">Not used</Tag> : needsConsent(asset) ? <Tag tone="warn">Needs permission</Tag> : asset.timesUsed ? `Used ${asset.timesUsed} ${asset.timesUsed === 1 ? 'time' : 'times'}` : 'Not used yet'}
              </span>
            </button>
          </li>
        ))}
      </ul>

      {opened && (
        <Dialog title={opened.piece || (opened.kind === 'clip' ? 'Video' : 'Photo')} onClose={() => setOpened(null)}>
          {opened.kind === 'clip' ? <video src={opened.url} controls playsInline className="max-h-[50dvh] w-full rounded" /> : <Thumb url={opened.url} alt={opened.description ?? ''} className="max-h-[50dvh] [&>img]:object-contain" />}
          <div className="flex flex-col gap-3 text-sm leading-relaxed">
            {opened.description && <p>{opened.description}</p>}
            {opened.rejectReason && <p className="rounded-md bg-bad-soft px-3 py-2 text-bad">Posts will not use this: {opened.rejectReason}.</p>}
            {opened.hasPeople && (
              <label className="flex min-h-11 items-center gap-3">
                <input type="checkbox" checked={!!opened.consent} onChange={(e) => consent(opened, e.target.checked)} className="h-5 w-5 accent-[#16212C]" />
                The people in this photo agreed to its use
              </label>
            )}
            <p className="text-muted">{opened.timesUsed ? `Used in ${opened.timesUsed} ${opened.timesUsed === 1 ? 'post' : 'posts'}.` : 'Not used in a post yet.'}</p>
          </div>
          <Button kind="danger" busy={busy} className="self-start" onClick={() => remove([opened.id])}>Delete</Button>
        </Dialog>
      )}
    </div>
  );
}
