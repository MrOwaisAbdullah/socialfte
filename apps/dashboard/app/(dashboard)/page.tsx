'use client';

// Home answers one question: what should I do next for this brand?
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Check, Circle } from 'lucide-react';
import type { Item } from '@/components/review/DraftCard';
import { useShell } from '@/components/shell/Shell';
import { RowsSkeleton, TilesSkeleton } from '@/components/Skeleton';
import { Button, ButtonLink, Empty, PageHead, Panel } from '@/components/ui';
import Thumb from '@/components/Thumb';
import { api } from '@/lib/api';
import { formatName, platformName } from '@/lib/platforms';
import { setupSteps } from '@/lib/setup-steps';
import { day, when } from '@/lib/when';

const WEEK = 7 * 86_400_000;

/** Seven days side by side, so a day with nothing on it is easy to see. On a phone only the days with posts. */
function Week({ items, timezone }: { items: Item[]; timezone: string }) {
  const key = (date: Date) => date.toLocaleDateString('en-CA', { timeZone: timezone });
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() + i * 86_400_000));
  const inWeek = items.some((item) => days.some((d) => key(d) === key(new Date(item.scheduledAt!))));
  return (
    <>
      {!inWeek && <p className="mb-4 text-sm text-muted">Nothing goes out this week. The next post is set for {when(items[0].scheduledAt, timezone)}.</p>}
      <ol className="grid gap-2 sm:grid-cols-7">
        {days.map((date, i) => {
          const on = items.filter((item) => key(new Date(item.scheduledAt!)) === key(date));
          const first = on[0];
          return (
            <li key={key(date)} className={`min-w-0 items-center gap-3 sm:flex sm:flex-col sm:items-stretch sm:gap-1.5 ${first ? 'flex' : 'hidden'}`}>
              <span className="w-24 shrink-0 text-sm font-medium sm:w-auto">{i === 0 ? 'Today' : date.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: timezone })}</span>
              {first ? (
                <>
                  <Thumb url={first.images[0]} className="h-16 w-14 sm:aspect-[4/5] sm:h-auto sm:w-full" />
                  <span className="min-w-0 text-xs leading-relaxed text-muted">
                    <span className="block font-semibold text-dark">{new Date(first.scheduledAt!).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: timezone })}{on.length > 1 && `, and ${on.length - 1} more`}</span>
                    <span className="block truncate">{platformName(first.platform)}</span>
                  </span>
                </>
              ) : <span className="flex aspect-[4/5] items-center justify-center rounded-md border border-dashed border-dark/25 px-1 text-center text-xs text-muted">Nothing yet</span>}
            </li>
          );
        })}
      </ol>
    </>
  );
}

export default function HomePage() {
  const { brand, reload, toast } = useShell();
  const [waiting, setWaiting] = useState<Item[]>([]);
  const [next, setNext] = useState<Item[]>([]);
  const [loaded, setLoaded] = useState(false);
  // Set when drafts are asked for, until a newer outcome than the one before arrives.
  const [asked, setAsked] = useState<{ before: string | undefined } | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      api<{ items: Item[] }>('/api/review?state=review'), api<{ items: Item[] }>('/api/review?state=approved'),
    ]);
    if (a.ok) setWaiting(a.data.items.filter((i) => !i.isTest));
    setLoaded(true);
    if (b.ok) setNext(b.data.items.filter((i) => i.scheduledAt).sort((x, y) => x.scheduledAt!.localeCompare(y.scheduledAt!)));
  }, []);
  useEffect(() => {
    load();
  }, [load, brand.waiting, brand.scheduled]);

  const last = brand.lastDraft;
  const drafting = brand.drafting || (asked !== null && (!last || last.at === asked.before));
  useEffect(() => {
    if (!drafting) return setAsked(null);
    const timer = setInterval(reload, 8000);
    return () => clearInterval(timer);
  }, [drafting, reload]);

  async function makeDrafts() {
    setAsked({ before: last?.at });
    const reply = await api(`/api/brands/${brand.id}/draft`, { method: 'POST' });
    if (!reply.ok) {
      setAsked(null);
      toast({ text: reply.error, bad: true });
    }
  }

  const steps = setupSteps(brand);
  const done = steps.filter((s) => s.done).length;
  const step = steps.find((s) => !s.done);
  const expiring = brand.accounts.filter((a) => a.expiresAt && new Date(a.expiresAt).getTime() < Date.now() + WEEK);
  const ready = brand.photos > 0 || brand.facts > 0;
  const headline = brand.waiting ? `${brand.waiting} ${brand.waiting === 1 ? 'post needs' : 'posts need'} your review`
    : step ? 'Finish setting up' : brand.scheduled ? 'Nothing to review' : 'Ready for new drafts';

  return (
    <div className="flex flex-col gap-6">
      <PageHead title={headline}
        intro={brand.waiting ? 'Nothing goes out until you approve it.'
          : step ? `${brand.name} is ${done} of ${steps.length} steps set up. Next: ${step.title.toLowerCase()}.`
          : `${brand.scheduled} scheduled, ${brand.published} published so far. New drafts are made every day at 4:00.`}
        action={<>
          {brand.waiting > 0 && <ButtonLink href="/review">Review posts</ButtonLink>}
          {brand.status !== 'archived' && <Button kind={brand.waiting || step ? 'plain' : 'primary'} busy={drafting} disabled={!ready} onClick={makeDrafts}>{drafting ? 'Making drafts' : 'Make drafts now'}</Button>}
        </>} />

      <div aria-live="polite" className="empty:hidden">
        {drafting ? <p className="rounded-md bg-info-soft px-4 py-3 text-sm text-info">Drafts are being made. This takes a few minutes. You can leave this page, they will appear in Review.</p>
          : last && (last.error || last.made === 0) ? (
            <p className="rounded-md bg-warn-soft px-4 py-3 text-sm text-warn">
              The last try made no new drafts. {last.error || 'The next topics may not be due yet, or there are too few unused photos. Adding photos and facts helps.'}
            </p>
          ) : null}
      </div>

      {(brand.problems > 0 || expiring.length > 0) && (
        <ul aria-label="Needs attention" className="flex flex-col divide-y divide-bad/20 rounded-xl bg-bad-soft px-4 text-sm text-bad">
          {brand.problems > 0 && (
            <li className="flex flex-wrap items-center justify-between gap-x-4 py-1.5"><span className="py-1.5">{brand.problems} {brand.problems === 1 ? 'post' : 'posts'} did not go out, or may be live without us knowing.</span>
              <Link href="/posts?show=problems" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">See what failed</Link></li>
          )}
          {expiring.map((a) => (
            <li key={a.platform} className="flex flex-wrap items-center justify-between gap-x-4 py-1.5">
              <span className="py-1.5">The {platformName(a.platform)} sign-in {new Date(a.expiresAt!) < new Date() ? 'ran out' : 'runs out'} on {day(a.expiresAt)}. Posts stop until it is renewed.</span>
              <Link href="/brand#accounts" className="inline-flex min-h-11 items-center font-semibold underline underline-offset-4">Renew it</Link>
            </li>
          ))}
        </ul>
      )}

      {!loaded && brand.waiting > 0 && <TilesSkeleton what="posts to review" count={Math.min(brand.waiting, 4)} columns="sm:grid-cols-4" />}
      {waiting.length > 0 && (
        <section aria-label="Waiting for you">
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {waiting.slice(0, 4).map((item) => (
              <li key={item.id}>
                <Link href={`/review#${item.id}`} className="block overflow-hidden rounded-xl border border-line bg-light pb-3 hover:border-dark/50">
                  <Thumb url={item.images[0]} className="aspect-[4/5] w-full !rounded-none" />
                  <span className="mt-2.5 block truncate px-3 text-sm font-medium">{item.topic || item.caption || 'No caption'}</span>
                  <span className="block truncate px-3 text-xs text-muted">{formatName(item.format)} for {platformName(item.platform)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {step && (
        <Panel title="Set up this brand" intro={`${done} of ${steps.length} done`}>
          <ol className="flex flex-col divide-y divide-line">
            {steps.map((s) => (
              <li key={s.key} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
                {s.done ? <Check aria-label="Done" size={20} className="shrink-0 text-ok" /> : <Circle aria-label="Not done" size={20} className="shrink-0 text-muted" />}
                <span className="min-w-0 flex-1 basis-52 text-sm">
                  <span className={s.done ? 'text-muted' : 'font-semibold text-dark'}>{s.title}</span>
                  {!s.done && <span className="block text-muted">{s.why}</span>}
                </span>
                {!s.done && <ButtonLink href={s.href} kind={s === step && !brand.waiting ? 'primary' : 'plain'}>{s.action}</ButtonLink>}
              </li>
            ))}
          </ol>
        </Panel>
      )}

      {!loaded && brand.scheduled > 0 && <RowsSkeleton what="what goes out next" count={Math.min(brand.scheduled, 3)} picture />}
      {next.length > 0 ? (
        <Panel title="The next 7 days" action={<ButtonLink href="/calendar" kind="plain">Open calendar</ButtonLink>}>
          <Week items={next} timezone={brand.timezone} />
        </Panel>
      ) : !step && !brand.waiting && (
        <Empty title="Nothing is scheduled" action={<ButtonLink href="/posts" kind="plain">See all posts</ButtonLink>}>Make drafts now, then approve the ones you like. They go out at the time you choose.</Empty>
      )}
    </div>
  );
}
