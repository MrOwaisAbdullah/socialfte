'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import Thumb, { isVideo, Player } from '@/components/Thumb';
import AllDialog from '@/components/review/AllDialog';
import Filters, { filterQuery, NO_FILTER } from '@/components/review/Filters';
import { TilesSkeleton } from '@/components/Skeleton';
import { Button, ButtonLink, Dialog, Empty, PageHead, Problem, StateTag, Tabs, Tag } from '@/components/ui';
import { api } from '@/lib/api';
import { formatName, platformName, POST_TYPES } from '@/lib/platforms';
import { canMove } from '@/lib/post-states';
import { when } from '@/lib/when';

type Post = {
  id: string; platform: string; format: string; state: string; caption: string | null; renderUrl: string | null; scheduledAt: string | null;
  error: string | null; createdAt: string | null; isTest?: boolean; slides?: string[]; aiImage?: boolean;
};
const SHOW = {
  all: { label: 'All', states: '' },
  review: { label: 'To review', states: 'review' },
  scheduled: { label: 'Scheduled', states: 'approved,publishing,tiktok_ready' },
  published: { label: 'Published', states: 'published' },
  problems: { label: 'Problems', states: 'failed,publish_unknown' },
  rejected: { label: 'Rejected', states: 'rejected,skipped' },
};
type Show = keyof typeof SHOW;

export default function PostsPage() {
  const { brand, ask, toast, reload } = useShell();
  const [show, setShow] = useState<Show | null>(null);
  const [chosen, setFilter] = useState(NO_FILTER);
  const [posts, setPosts] = useState<Post[] | null>(null);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<Post | null>(null);
  const [picked, setPicked] = useState<Set<string> | null>(null); // null while not selecting
  const [busy, setBusy] = useState('');
  const [deciding, setDeciding] = useState(false); // the window for all posts at once

  // The tab is in the address, so Home can link to one and Back returns to it.
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('show');
    setShow(asked && asked in SHOW ? (asked as Show) : 'all');
  }, []);
  // Only scheduled posts have a day to go out.
  const filter = { ...chosen, day: show === 'scheduled' ? chosen.day : '' };
  const narrowed = filterQuery(filter);
  const choose = (next: Show) => {
    setShow(next);
    setPicked(null);
    window.history.replaceState(null, '', next === 'all' ? '/posts' : `/posts?show=${next}`);
  };

  const load = useCallback(async () => {
    if (!show) return;
    const states = SHOW[show].states;
    const reply = await api<Post[]>(`/api/posts?${[states && `state=${states}`, narrowed].filter(Boolean).join('&')}`);
    if (!reply.ok) return setError(reply.error);
    setError('');
    setPosts(reply.data);
  }, [show, narrowed]);
  useEffect(() => {
    setPosts(null);
    load();
  }, [load]);

  const visible = (posts ?? []).filter((p) => (!filter.platform || p.platform === filter.platform) && (!filter.type || POST_TYPES.find((t) => t.id === filter.type)!.formats.includes(p.format)));
  const refresh = () => Promise.all([load(), reload()]);

  async function move(post: Post, state: string, said: string, now = false) {
    // Shown at once and saved meanwhile. A refusal is said, and the list is read again either way.
    setOpened(null);
    const states = SHOW[show ?? 'all'].states;
    setPosts((now) => now && (states && !states.split(',').includes(state) ? now.filter((p) => p.id !== post.id) : now.map((p) => (p.id === post.id ? { ...p, state, error: null } : p))));
    toast({ text: said });
    const reply = await api<{ scheduledAt?: string | null }>(`/api/posts/${post.id}`, { method: 'PATCH', body: { state, ...(now ? { when: 'now' } : {}) } });
    if (!reply.ok) toast({ text: `Not saved: ${reply.error}`, bad: true });
    else if (state === 'approved' && !now && reply.data?.scheduledAt) toast({ text: `Approved. It goes out ${when(reply.data.scheduledAt, brand.timezone)}.` });
    await refresh();
  }

  async function remove(ids: string[]) {
    const n = ids.length;
    if (!(await ask({ title: n === 1 ? 'Delete this post?' : `Delete ${n} posts?`, text: 'It is removed here for good. A post that is already live stays on the platform.', yes: n === 1 ? 'Delete post' : `Delete ${n} posts`, danger: true }))) return;
    setBusy('delete');
    const reply = await api('/api/posts/bulk-delete', { method: 'POST', body: { ids } });
    setBusy('');
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    toast({ text: n === 1 ? 'Post deleted.' : `${n} posts deleted.` });
    setOpened(null);
    setPicked(null);
    await refresh();
  }

  async function rejectPicked() {
    setBusy('rejected');
    const list = visible.filter((p) => picked!.has(p.id) && !p.isTest && canMove(p.state, 'rejected'));
    const replies = await Promise.all(list.map((p) => api(`/api/posts/${p.id}`, { method: 'PATCH', body: { state: 'rejected' } })));
    const done = replies.filter((r) => r.ok).length;
    setBusy('');
    setPicked(null);
    toast({ text: done === picked!.size ? `${done} rejected.` : `${done} of ${picked!.size} rejected. The others cannot be rejected any more.`, bad: done < picked!.size });
    await refresh();
  }

  const toggle = (id: string) => setPicked((now) => {
    const next = new Set(now);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="All posts" intro={`Every post made for ${brand.name}, newest first. To approve one, open it in Review.`}
        action={visible.length > 0 && <>
          <Button kind="plain" onClick={() => setPicked(picked ? null : new Set())}>{picked ? 'Stop selecting' : 'Select several'}</Button>
          {!picked && show && <Button kind="plain" onClick={() => setDeciding(true)}>{show === 'review' ? 'Approve, reject or delete all' : show === 'scheduled' ? 'Move or remove all' : 'Delete all'}</Button>}
        </>} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Tabs label="Which posts" value={show ?? 'all'} onChange={choose} items={(Object.keys(SHOW) as Show[]).map((id) => ({ id, label: SHOW[id].label, count: id === 'review' ? brand.waiting : id === 'problems' ? brand.problems : undefined }))} />
        <Filters value={filter} onChange={(next) => { setFilter(next); setPicked(null); }} days={show === 'scheduled'} />
      </div>

      {picked && (
        <div className="sticky top-16 z-20 flex flex-wrap items-center gap-2 rounded-xl border border-dark/25 bg-light p-3 text-sm lg:top-2">
          <span className="mr-auto font-semibold">{picked.size} selected</span>
          <Button kind="plain" onClick={() => setPicked(new Set(picked.size === visible.length ? [] : visible.map((p) => p.id)))}>{picked.size === visible.length ? 'Clear' : 'Select all'}</Button>
          <Button kind="plain" disabled={!picked.size} busy={busy === 'rejected'} onClick={rejectPicked}>Reject</Button>
          <Button kind="danger" disabled={!picked.size} busy={busy === 'delete'} onClick={() => remove([...picked])}>Delete</Button>
        </div>
      )}

      {error && <Problem>{error}</Problem>}
      {!posts && !error && <TilesSkeleton what="posts" />}
      {posts && visible.length === 0 && (
        <Empty title={show === 'all' && !narrowed ? 'No posts yet' : 'No posts here'} action={narrowed ? <Button kind="plain" onClick={() => setFilter(NO_FILTER)}>Show all posts</Button> : show === 'all' && <ButtonLink href="/" kind="plain">Go to Home</ButtonLink>}>
          {show === 'all' && !narrowed ? 'Make the first drafts from Home.' : 'Choose another tab, platform or type.'}
        </Empty>
      )}
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {visible.map((post) => (
          <li key={post.id} className="min-w-0">
            <button type="button" onClick={() => (picked ? toggle(post.id) : setOpened(post))} aria-pressed={picked ? picked.has(post.id) : undefined}
              className={`flex h-full w-full flex-col overflow-hidden rounded-xl border bg-light pb-3 text-left hover:border-dark/50 ${picked?.has(post.id) ? 'border-dark ring-2 ring-dark' : 'border-line'}`}>
              <Thumb url={post.renderUrl} className="aspect-[4/5] w-full !rounded-none" />
              <span className="mt-2.5 flex flex-wrap gap-1 px-3"><StateTag state={post.state} />{post.isTest && <Tag tone="info">Test</Tag>}</span>
              <span className="mx-3 mt-1.5 line-clamp-2 text-sm text-dark">{post.caption || 'No caption'}</span>
              <span className="mt-auto px-3 pt-1 text-xs text-muted">{platformName(post.platform)}{post.scheduledAt ? `, ${when(post.scheduledAt, brand.timezone)}` : ''}</span>
            </button>
          </li>
        ))}
      </ul>
      {posts?.length === 100 && <p className="text-sm text-muted">Showing the newest 100.</p>}

      {deciding && show && (
        <AllDialog states={SHOW[show].states.split(',').filter(Boolean)} filter={filter} where={show === 'all' ? 'posts' : `in “${SHOW[show].label}”`}
          actions={show === 'review' ? ['approve', 'reject', 'delete'] : show === 'scheduled' ? ['spread', 'back', 'reject', 'delete'] : ['delete']} onClose={() => setDeciding(false)} onDone={refresh} />
      )}

      {opened && (
        <Dialog wide title={`${formatName(opened.format)} for ${platformName(opened.platform)}`} onClose={() => setOpened(null)}>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-2">
              {opened.renderUrl && isVideo(opened.renderUrl)
                ? <Player url={opened.renderUrl} />
                : <Thumb url={opened.renderUrl} alt="The post" className="aspect-[4/5] w-full" />}
              {(opened.slides?.length ?? 0) > 1 && <div className="flex gap-2 overflow-x-auto pb-1">{opened.slides!.map((url, i) => <a key={url} href={url} target="_blank" rel="noopener noreferrer"><Thumb url={url} alt={`Slide ${i + 1}`} className="h-28 w-[5.6rem]" /></a>)}</div>}
            </div>
            <div className="flex min-w-0 flex-col gap-4 text-sm leading-relaxed">
              <p className="flex flex-wrap items-center gap-2"><StateTag state={opened.state} />{opened.isTest && <Tag tone="info">Test, cannot be published</Tag>}{opened.aiImage && <Tag>AI background</Tag>}</p>
              <p className="whitespace-pre-wrap">{opened.caption || 'No caption'}</p>
              {opened.error && <p className="rounded-md bg-bad-soft px-3 py-2 text-bad">{opened.error}</p>}
              <p className="text-muted">Made {when(opened.createdAt, brand.timezone)}.{opened.scheduledAt && ` Set for ${when(opened.scheduledAt, brand.timezone)}.`}</p>
              <div className="mt-auto flex flex-wrap gap-2 border-t border-line pt-4">
                {opened.state === 'review' && <ButtonLink href={`/review#${opened.id}`}>Open in review</ButtonLink>}
                {opened.state === 'publish_unknown' && <ButtonLink href="/review">Settle it in review</ButtonLink>}
                {!opened.isTest && opened.state === 'tiktok_ready' && <Button kind="good" onClick={() => move(opened, 'published', 'Marked as published.')}>It is live on TikTok</Button>}
                {!opened.isTest && ['failed', 'rejected', 'skipped', 'draft', 'render'].includes(opened.state) && opened.renderUrl && (
                  <>
                    <Button kind="good" onClick={() => move(opened, 'approved', 'Approved. It goes out in the next free place.')}>{opened.state === 'failed' ? 'Send again' : 'Approve'}</Button>
                    <Button kind="plain" onClick={() => move(opened, 'approved', 'Approved. It goes out in a few minutes.', true)}>{opened.state === 'failed' ? 'Send now' : 'Publish now'}</Button>
                  </>
                )}
                {!opened.isTest && opened.state === 'approved' && <Button kind="plain" onClick={() => move(opened, 'review', 'Taken back. It is waiting for review again.')}>Take back approval</Button>}
                {opened.renderUrl && <Link href={opened.renderUrl} target="_blank" className="inline-flex min-h-11 items-center px-2 text-accent underline underline-offset-4">Open the file</Link>}
                <Button kind="danger" className="ml-auto" busy={busy === 'delete'} onClick={() => remove([opened.id])}>Delete</Button>
              </div>
            </div>
          </div>
        </Dialog>
      )}
    </div>
  );
}
