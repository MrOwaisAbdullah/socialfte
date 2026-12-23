'use client';

// Put a post on a day: one already made for the platform, or a copy of one made for
// another platform. A copy is a new draft and has to be approved like any other.
import { useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import Thumb from '@/components/Thumb';
import { RowsSkeleton } from '@/components/Skeleton';
import { Button, Dialog, Field, INPUT, StateTag } from '@/components/ui';
import { api } from '@/lib/api';
import { PLATFORMS, platformName } from '@/lib/platforms';
import { when } from '@/lib/when';
import { fromZone } from '@/lib/zone';

type Post = { id: string; platform: string; format: string; state: string; caption: string | null; renderUrl: string | null; scheduledAt: string | null };

export default function AddToCalendar({ date, onClose, onAdded }: { date: string; onClose: () => void; onAdded: () => Promise<void> }) {
  const { brand, toast } = useShell();
  const targets = PLATFORMS.filter((p) => !brand.targetPlatforms?.length || brand.targetPlatforms.includes(p.id));
  const [platform, setPlatform] = useState(targets[0].id);
  const [time, setTime] = useState('18:00');
  const [lists, setLists] = useState<{ own: Post[]; other: Post[] } | null>(null);
  const [busy, setBusy] = useState('');

  useEffect(() => {
    let stale = false;
    setLists(null);
    Promise.all([api<Post[]>(`/api/posts?schedulable=1&platform=${platform}`), api<Post[]>(`/api/posts?schedulable=1&crossPublishTo=${platform}`)])
      .then(([own, other]) => { if (!stale) setLists({ own: own.ok ? own.data : [], other: other.ok ? other.data : [] }); });
    return () => { stale = true; };
  }, [platform]);

  async function add(post: Post, copy: boolean) {
    const at = fromZone(date, time, brand.timezone);
    if (at < new Date()) return toast({ text: 'That time has passed. Choose a later one.', bad: true });
    setBusy(post.id);
    const reply = copy
      ? await api(`/api/posts/${post.id}/duplicate`, { method: 'POST', body: { platform, scheduledAt: at.toISOString() } })
      : await api(`/api/posts/${post.id}`, { method: 'PATCH', body: { scheduledAt: at.toISOString() } });
    setBusy('');
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    toast({ text: copy ? `Copied to ${platformName(platform)}. Approve the copy in Review.` : 'Added to the calendar.' });
    await onAdded();
  }

  const row = (post: Post, copy: boolean) => (
    <li key={post.id} className="flex items-center gap-3 py-2">
      <Thumb url={post.renderUrl} className="h-14 w-12" />
      <span className="min-w-0 flex-1 text-sm">
        <span className="block truncate">{post.caption || 'No caption'}</span>
        <span className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted"><StateTag state={post.state} />{copy ? `From ${platformName(post.platform)}` : post.scheduledAt ? `Now ${when(post.scheduledAt, brand.timezone)}` : 'No time set'}</span>
      </span>
      <Button kind="plain" busy={busy === post.id} disabled={!!busy} onClick={() => add(post, copy)}>{copy ? 'Copy here' : 'Put here'}</Button>
    </li>
  );
  const heading = new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  return (
    <Dialog wide title={`Add a post on ${heading}`} onClose={onClose}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Platform"><select value={platform} onChange={(e) => setPlatform(e.target.value)} className={INPUT}>{targets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <Field label="Time"><input type="time" required value={time} onChange={(e) => setTime(e.target.value || '18:00')} className={INPUT} /></Field>
      </div>
      {!lists ? <RowsSkeleton what="posts" count={3} picture /> : (
        <div className="flex flex-col gap-5">
          <section><h3 className="font-semibold">Made for {platformName(platform)}</h3>
            {lists.own.length ? <ul className="divide-y divide-line">{lists.own.map((p) => row(p, false))}</ul> : <p className="mt-1 text-sm text-muted">Nothing is waiting for this platform.</p>}</section>
          {lists.other.length > 0 && <section><h3 className="font-semibold">Copy one from another platform</h3><ul className="divide-y divide-line">{lists.other.map((p) => row(p, true))}</ul></section>}
        </div>
      )}
    </Dialog>
  );
}
