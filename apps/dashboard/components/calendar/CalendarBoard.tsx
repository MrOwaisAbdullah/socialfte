'use client';

// One week, on the brand's clock. Days are columns on a wide screen and a list on
// a phone. A post moves by dragging it, or by opening it and choosing a time.
import { FormEvent, useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useShell } from '@/components/shell/Shell';
import Thumb from '@/components/Thumb';
import { WeekSkeleton } from '@/components/Skeleton';
import { Button, ButtonLink, Dialog, Empty, Field, INPUT, PageHead, Problem, StateTag } from '@/components/ui';
import { api } from '@/lib/api';
import { formatName, platformName } from '@/lib/platforms';
import { fromZone, partsIn } from '@/lib/zone';
import AddToCalendar from './AddToCalendar';

type Post = {
  id: string; platform: string; format: string; state: string; caption: string | null; renderUrl: string | null;
  scheduledAt: string | null; time: string | null;
};
type Week = { weekStart: string; timezone: string; platforms: string[]; days: { date: string; platforms: Record<string, { cap: number; count: number; posts: Post[] }> }[] };

const SENT = ['published', 'publishing', 'publish_unknown'];
const HIDDEN = ['rejected', 'skipped'];
const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const mondayOf = (date: string) => addDays(date, -((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7));
const label = (date: string, options: Intl.DateTimeFormatOptions) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { ...options, timeZone: 'UTC' });

export default function CalendarBoard() {
  const { brand, toast, reload } = useShell();
  const today = partsIn(new Date(), brand.timezone).date;
  const [start, setStart] = useState(() => mondayOf(today));
  const [data, setData] = useState<Week | null>(null);
  const [error, setError] = useState('');
  const [opened, setOpened] = useState<{ post: Post; date: string } | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [over, setOver] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const reply = await api<Week>(`/api/posts?weekStart=${start}`);
    if (!reply.ok) return setError(reply.error);
    setError('');
    setData(reply.data);
  }, [start]);
  useEffect(() => {
    load();
  }, [load]);

  async function move(post: Post, date: string, time: string) {
    const at = fromZone(date, time, brand.timezone);
    if (at < new Date() && post.state === 'approved') return toast({ text: 'That time has passed. Choose a later one.', bad: true });
    setBusy(true);
    const reply = await api<{ capStatus?: { overCap: boolean; count: number; cap: number } }>(`/api/posts/${post.id}`, { method: 'PATCH', body: { scheduledAt: at.toISOString() } });
    setBusy(false);
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    const cap = reply.data.capStatus;
    toast(cap?.overCap
      ? { text: `Moved, but ${platformName(post.platform)} now has ${cap.count} posts that day and the limit is ${cap.cap}. The extra ones wait.`, bad: true }
      : { text: `Moved to ${label(date, { weekday: 'long' })}, ${time}.` });
    setOpened(null);
    await Promise.all([load(), reload()]);
  }

  const week = data?.weekStart === start ? data : null;
  const days = (week?.days ?? []).map((day) => ({
    date: day.date,
    posts: Object.values(day.platforms).flatMap((p) => p.posts).filter((p) => !HIDDEN.includes(p.state)).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99')),
    full: Object.entries(day.platforms).filter(([, p]) => p.count > p.cap).map(([id]) => platformName(id)),
  }));
  const end = addDays(start, 6);

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="Calendar" intro={`What goes out and when, in ${brand.timezone.replace(/_/g, ' ')} time. Posts still to review only go out once you approve them.`} />
      <div className="flex flex-wrap items-center gap-2">
        <Button kind="plain" aria-label="Week before" className="!px-3" onClick={() => setStart(addDays(start, -7))}><ChevronLeft aria-hidden size={18} /></Button>
        <Button kind="plain" aria-label="Week after" className="!px-3" onClick={() => setStart(addDays(start, 7))}><ChevronRight aria-hidden size={18} /></Button>
        <h2 className="px-2 text-lg font-semibold">{label(start, { day: 'numeric', month: 'short' })} to {label(end, { day: 'numeric', month: 'short', year: 'numeric' })}</h2>
        {start !== mondayOf(today) && <Button kind="plain" onClick={() => setStart(mondayOf(today))}>This week</Button>}
      </div>
      {error && <Problem>{error}</Problem>}
      {!week && !error && <WeekSkeleton />}
      {week && days.every((d) => d.posts.length === 0) && (
        <Empty title="Nothing is planned this week" action={brand.waiting > 0 && <ButtonLink href="/review">Review posts</ButtonLink>}>
          {brand.waiting > 0 ? `${brand.waiting} ${brand.waiting === 1 ? 'post is' : 'posts are'} waiting for review. Choose a time when you approve one, and it shows up here.` : 'Press the plus on a day to put a post there.'}
        </Empty>
      )}
      {week && (
        <ol className="grid gap-px overflow-hidden rounded-xl border border-line bg-line xl:grid-cols-7">
          {days.map(({ date, posts, full }) => (
            <li key={date} aria-label={label(date, { weekday: 'long', day: 'numeric', month: 'long' })}
              onDragOver={(e) => { e.preventDefault(); setOver(date); }} onDragLeave={() => setOver('')}
              onDrop={(e) => {
                e.preventDefault();
                setOver('');
                const post = days.flatMap((d) => d.posts).find((p) => p.id === e.dataTransfer.getData('text/plain'));
                if (post && !posts.includes(post)) move(post, date, post.time ?? '12:00');
              }}
              className={`flex min-w-0 flex-col gap-2 p-2.5 xl:min-h-64 ${over === date ? 'bg-info-soft' : date < today ? 'bg-canvas' : 'bg-light'}`}>
              <div className="flex min-h-8 items-center justify-between">
                <span className={`text-sm ${date === today ? 'font-semibold text-accent' : 'text-dark'}`}>{label(date, { weekday: 'short', day: 'numeric' })}{date === today && ', today'}</span>
                {date >= today && <button type="button" onClick={() => setAdding(date)} aria-label={`Add a post on ${label(date, { weekday: 'long' })}`} className="flex h-11 w-11 items-center justify-center rounded-md text-muted hover:bg-canvas hover:text-dark xl:h-8 xl:w-8"><Plus aria-hidden size={18} /></button>}
              </div>
              {full.length > 0 && <p className="text-xs text-bad">Over the daily limit: {full.join(', ')}</p>}
              {posts.map((post) => (
                <button key={post.id} type="button" draggable={!SENT.includes(post.state)} onDragStart={(e) => e.dataTransfer.setData('text/plain', post.id)} onClick={() => setOpened({ post, date })}
                  className={`flex items-start gap-2 rounded border border-line p-1.5 text-left hover:border-dark/50 xl:flex-col ${SENT.includes(post.state) ? '' : 'cursor-grab'}`}>
                  <Thumb url={post.renderUrl} className="h-16 w-14 xl:h-24 xl:w-full" />
                  <span className="flex min-w-0 flex-1 flex-col items-start gap-1 xl:w-full">
                    <span className="text-xs font-semibold tabular-nums">{post.time ?? 'No time set'}</span>
                    <span className="w-full truncate text-xs text-muted">{platformName(post.platform)}</span>
                    <StateTag state={post.state} />
                  </span>
                </button>
              ))}
              {posts.length === 0 && <p className="text-xs text-muted xl:sr-only">Nothing planned</p>}
            </li>
          ))}
        </ol>
      )}

      {opened && (
        <Dialog title={`${formatName(opened.post.format)} for ${platformName(opened.post.platform)}`} onClose={() => setOpened(null)}>
          <div className="flex items-start gap-4">
            <Thumb url={opened.post.renderUrl} className="aspect-[4/5] w-32" />
            <div className="flex min-w-0 flex-col gap-2 text-sm">
              <StateTag state={opened.post.state} />
              <p className="line-clamp-6">{opened.post.caption || 'No caption'}</p>
            </div>
          </div>
          {opened.post.state === 'review' && <ButtonLink href={`/review#${opened.post.id}`}>Open in review</ButtonLink>}
          {!SENT.includes(opened.post.state) && (
            <form className="flex flex-wrap items-end gap-2 border-t border-line pt-4" onSubmit={(e: FormEvent<HTMLFormElement>) => {
              e.preventDefault();
              const value = String(new FormData(e.currentTarget).get('when'));
              move(opened.post, value.slice(0, 10), value.slice(11, 16));
            }}>
              <Field label="Move to" className="flex-1"><input type="datetime-local" name="when" required defaultValue={`${opened.date}T${opened.post.time ?? '12:00'}`} className={INPUT} /></Field>
              <Button type="submit" kind="plain" busy={busy}>Move</Button>
            </form>
          )}
        </Dialog>
      )}
      {adding && <AddToCalendar date={adding} onClose={() => setAdding(null)} onAdded={async () => { setAdding(null); await Promise.all([load(), reload()]); }} />}
    </div>
  );
}
