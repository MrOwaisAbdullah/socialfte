'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import AllDialog from '@/components/review/AllDialog';
import Filters, { filterQuery, NO_FILTER } from '@/components/review/Filters';
import DraftCard, { type Decision, type Item } from '@/components/review/DraftCard';
import { useShell } from '@/components/shell/Shell';
import { PostSkeleton } from '@/components/Skeleton';
import { Button, ButtonLink, Empty, PageHead, Problem, Tabs } from '@/components/ui';
import Thumb from '@/components/Thumb';
import { api } from '@/lib/api';
import { formatName, platformName } from '@/lib/platforms';
import { when } from '@/lib/when';

type State = 'review' | 'approved' | 'failed' | 'publish_unknown';
const EMPTY: Record<State, [string, string]> = {
  review: ['Nothing to review', 'New drafts are made every day at 4:00 on the brand\'s clock. You can also make some now from Home.'],
  approved: ['Nothing is scheduled', 'Posts you approve wait here until they go out. You can still take them back.'],
  failed: ['Nothing failed', 'A post that could not be sent shows up here with the reason.'],
  publish_unknown: ['Nothing to check', 'If a platform never answered, the post waits here until you say whether it is live.'],
};

const LEAVE_MS = 160; // as long as .card-out in globals.css
const keyOf = (item: Item) => `${item.state}:${item.id}`;

export default function ReviewPage() {
  const { brand, brands, reload, toast } = useShell();
  const [state, setState] = useState<State>('review');
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState(NO_FILTER);
  const narrowed = filterQuery({ ...filter, day: state === 'approved' ? filter.day : '' });
  const [data, setData] = useState<{ items: Item[]; counts: Record<string, number> } | null>(null);
  const [error, setError] = useState('');
  const [at, setAt] = useState(0);
  const strip = useRef<HTMLUListElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const [deciding, setDeciding] = useState(false); // the window for all posts at once
  // Decided posts leave at once. The server is told meanwhile, and a refused one comes back.
  const [gone, setGone] = useState<Set<string>>(new Set());
  const [leaving, setLeaving] = useState<'' | 'yes' | 'no'>('');
  const [refused, setRefused] = useState<{ id: string; text: string } | null>(null);
  const saving = useRef(0);
  const newest = useRef(0); // the last decision. Only its message is brought up to date.
  const [placeKnown, setPlaceKnown] = useState(true);
  const turn = useRef(0); // the newest request for the list. An older answer is dropped.
  const shown = useRef(''); // the post on screen
  const wanted = useRef(''); // the post that should be on screen once the list has it

  const load = useCallback(async () => {
    const mine = ++turn.current;
    const reply = await api<{ items: Item[]; counts: Record<string, number> }>(`/api/review?state=${state}${all ? '&all=1' : ''}${narrowed ? `&${narrowed}` : ''}${window.location.hash ? `&first=${window.location.hash.slice(1)}` : ''}`);
    if (mine !== turn.current) return;
    if (!reply.ok) return setError(reply.error);
    setError('');
    wanted.current ||= shown.current;
    setPlaceKnown(saving.current === 0);
    setData(reply.data);
  }, [state, all, narrowed]);

  useEffect(() => {
    setData(null);
    setAt(0);
    load();
  }, [load]);

  // Home links to one draft. It exists only once the list has loaded.
  const loaded = data !== null;
  useEffect(() => {
    if (!loaded || !window.location.hash) return;
    const asked = data.items.findIndex((i) => i.id === window.location.hash.slice(1));
    if (asked >= 0) setAt(asked);
    window.history.replaceState(null, '', '/review');
    // Only when a list arrives. Going on from there is the person's choice.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // One post at a time. A decided post leaves the list, so the next one takes its place.
  const items = (data?.items ?? []).filter((i) => !gone.has(keyOf(i)));
  const place = Math.min(at, Math.max(items.length - 1, 0));
  const item = items[place];
  const left = (data?.items.length ?? 0) - items.length;
  const count = (id: State) => Math.max((data?.counts[id] ?? 0) - (id === state ? left : 0), 0);
  const total = Math.max(count(state), items.length);
  shown.current = item?.id ?? '';
  // New drafts arrive on top. The post being read stays where the eye is.
  useLayoutEffect(() => {
    const found = wanted.current ? items.findIndex((i) => i.id === wanted.current) : -1;
    if (found < 0) return;
    wanted.current = '';
    setAt(found);
    // Only when the list changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, gone]);
  useEffect(() => {
    const row = strip.current;
    const tile = row?.children[place] as HTMLElement | undefined;
    // Moves the strip alone. scrollIntoView would move the page as well.
    if (row && tile) row.scrollLeft = tile.offsetLeft - row.offsetLeft - row.clientWidth / 2 + tile.clientWidth / 2;
  }, [place, items.length]);

  const done = async () => {
    await Promise.all([load(), reload()]);
  };
  // A decision may settle after the tab was changed, so it reloads what is open by then.
  const latest = useRef(done);
  latest.current = done;
  const settle = () => {
    if (--saving.current === 0) latest.current();
  };
  const go = (to: number) => {
    wanted.current = '';
    setAt(to);
  };

  async function decide(one: Item, { action, said, extra = {} }: Decision) {
    if (leaving) return;
    const send = (what: string, more = {}) => api<{ scheduledAt?: string | null }>(`/api/review/${one.id}`, {
      method: 'POST', brandId: one.brandId, body: { action: what, brandId: one.brandId, contentHash: one.contentHash, ...more },
    });
    const bring = (id: string) => {
      wanted.current = id;
      setGone((now) => new Set([...now].filter((key) => !key.endsWith(one.id))));
    };
    saving.current++;
    const mine = ++newest.current;
    if (action === 'approve') setPlaceKnown(false);
    setRefused(null);
    setLeaving(action === 'reject' ? 'no' : 'yes');
    const saved = send(action, extra);
    const undo = action !== 'approve' ? undefined : { label: 'Undo', run: async () => {
      newest.current++;
      saving.current++;
      bring(one.id);
      const undone = (await saved).ok ? await send('undo') : null;
      if (undone) toast(undone.ok ? { text: 'Taken back. It is waiting for review again.' } : { text: undone.error, bad: true });
      settle();
    } };
    toast({ text: said, action: undo });
    const [reply] = await Promise.all([saved, new Promise<void>((resolve) => setTimeout(() => {
      wanted.current = '';
      setGone((now) => new Set([...[...now].filter((key) => !key.endsWith(one.id)), keyOf(one)]));
      setLeaving('');
      // On a phone the buttons are far down, so the next post starts from its top.
      if (card.current && card.current.getBoundingClientRect().top < 0) card.current.scrollIntoView({ block: 'start' });
      resolve();
    }, LEAVE_MS))]);
    if (!reply.ok) {
      // It comes back to its place. What is on screen now stays there.
      bring(shown.current || one.id);
      setRefused({ id: one.id, text: reply.error });
      toast({ text: `Not saved: ${reply.error}`, bad: true, action: { label: 'Show the post', run: () => bring(one.id) } });
    }
    // The server chose the place. Say so if it is another one than the page expected.
    const placed = reply.ok && reply.data?.scheduledAt && extra.when === 'slot' ? `Approved. It goes out ${when(reply.data.scheduledAt, one.timezone)}.` : said;
    if (placed !== said && mine === newest.current) toast({ text: placed, action: undo });
    settle();
  }
  const tab = (id: State, label: string) => ({ id, label, count: data ? count(id) : undefined, quiet: id === 'approved' });

  return (
    <div className="flex flex-col gap-5">
      <PageHead title="Review" intro="Check the picture and the words, then approve or reject. Nothing goes out without your approval."
        action={<>
          {state === 'review' && !all && total > 1 && <Button kind="plain" onClick={() => setDeciding(true)}>Approve, reject or delete all</Button>}
          {state === 'approved' && !all && total > 0 && <Button kind="plain" onClick={() => setDeciding(true)}>Move or remove all</Button>}
          {brands.length > 1 && (
          <div role="group" aria-label="Whose posts" className="flex rounded-md border border-dark/25 bg-white p-0.5 text-sm">
            {[false, true].map((value) => (
              <button key={String(value)} type="button" aria-pressed={all === value} onClick={() => setAll(value)}
                className={`min-h-10 rounded px-3 ${all === value ? 'bg-primary font-semibold text-white' : 'text-dark'}`}>{value ? 'All brands' : `Only ${brand.name}`}</button>
            ))}
          </div>
          )}
        </>} />
      <div className="flex flex-wrap items-end justify-between gap-3">
      <Tabs label="Which posts" value={state} onChange={setState} items={[
        tab('review', 'To review'), tab('approved', 'Scheduled'), tab('failed', 'Failed'),
        // Rare, so it is only offered when there is one.
        ...(data?.counts.publish_unknown || state === 'publish_unknown' ? [tab('publish_unknown', 'Check if live')] : []),
      ]} />
      <Filters value={filter} onChange={setFilter} days={state === 'approved'} />
      </div>
      {error && <Problem>{error}</Problem>}
      {!data && !error && <PostSkeleton what="posts" strip />}
      {data && items.length === 0 && (total > 0 ? <PostSkeleton what="posts" strip /> : narrowed ? (
        <Empty title="No posts match" action={<Button kind="plain" onClick={() => setFilter(NO_FILTER)}>Show all posts</Button>}>Choose another platform, type or day.</Empty>
      ) : (
        <Empty title={EMPTY[state][0]} action={state === 'review' && <ButtonLink href="/" kind="plain">Go to Home</ButtonLink>}>{EMPTY[state][1]}</Empty>
      ))}
      {item && (
        <>
          {items.length > 1 && (
            <div className="flex items-center gap-2">
              <Button kind="plain" aria-label="Post before" className="!px-3" disabled={place === 0} onClick={() => go(place - 1)}><ChevronLeft aria-hidden size={18} /></Button>
              <ul ref={strip} aria-label="Posts in this list" className="no-bar flex min-w-0 flex-1 gap-2 overflow-x-auto p-1">
                {items.map((one, i) => (
                  <li key={one.id} className="shrink-0">
                    <button type="button" onClick={() => go(i)} aria-current={i === place || undefined} aria-label={`Post ${i + 1}, ${formatName(one.format)} for ${platformName(one.platform)}`}
                      className={`block rounded-md ${i === place ? 'ring-[3px] ring-dark' : 'opacity-60 hover:opacity-100'}`}><Thumb url={one.images[0]} className="h-16 w-14" /></button>
                  </li>
                ))}
              </ul>
              <Button kind="plain" aria-label="Next post" className="!px-3" disabled={place === items.length - 1} onClick={() => go(place + 1)}><ChevronRight aria-hidden size={18} /></Button>
              <span className="hidden whitespace-nowrap text-sm tabular-nums text-muted sm:block">{place + 1} of {total}</span>
            </div>
          )}
          <div ref={card} key={`${item.id}-${item.contentHash}`} inert={!!leaving} className={`scroll-mt-20 ${leaving === 'yes' ? 'card-out' : leaving === 'no' ? 'card-out card-no' : 'card-in'}`}>
            <DraftCard item={item} showBrand={all} problem={refused?.id === item.id ? refused.text : ''} placeKnown={placeKnown} onDecide={(decision) => decide(item, decision)} onDone={done} />
          </div>
        </>
      )}
      {deciding && <AllDialog states={[state]} filter={{ ...filter, day: state === 'approved' ? filter.day : '' }} where={state === 'approved' ? 'in “Scheduled”' : 'to review'} actions={state === 'approved' ? ['spread', 'back', 'reject', 'delete'] : ['approve', 'reject', 'delete']} onClose={() => setDeciding(false)} onDone={() => latest.current()} />}
    </div>
  );
}
