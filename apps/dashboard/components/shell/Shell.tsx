'use client';

// The frame around every screen: which brand you are in, and where you can go.
// The brand block is the one strong colour on screen, and it is the brand's own,
// so it is hard to work on the wrong one.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity, CalendarDays, ChartColumn, ChevronsUpDown, CircleCheck, FileText, House, Images, Lightbulb, Menu, Newspaper, Plus, Settings, Store, Tag, Timer, X, SlidersHorizontal } from 'lucide-react';
import { api, setPageBrand } from '@/lib/api';
import type { BrandOverview } from '@/lib/overview';
import { colorOf, deep, inkOn } from '@/lib/when';
import { PRODUCT_FULL } from '@/lib/product';
import Logo from '@/components/Logo';
import { FrameSkeleton } from '@/components/Skeleton';
import { Button, Count, Dialog } from '@/components/ui';
import BrandMark from './BrandMark';

type Data = { current: string; brands: BrandOverview[] };
type Toast = { text: string; bad?: boolean; action?: { label: string; run: () => void } };
type Question = { title: string; text: string; yes: string; danger?: boolean };
type ShellValue = {
  brand: BrandOverview; brands: BrandOverview[]; reload: () => Promise<void>;
  open: (id: string, path?: string) => Promise<void>;
  toast: (toast: Toast) => void; ask: (question: Question) => Promise<boolean>;
};
const Context = createContext<ShellValue | null>(null);

export function useShell() {
  const value = useContext(Context);
  if (!value) throw new Error('useShell is only for screens inside the shell.');
  return value;
}

type Item = { href: string; label: string; Icon: typeof House; count?: number };
function places(brand: BrandOverview): { title?: string; items: Item[] }[] {
  return [
    { items: [
      { href: '/', label: 'Home', Icon: House },
      { href: '/review', label: 'Review', Icon: CircleCheck, count: brand.waiting },
      { href: '/calendar', label: 'Calendar', Icon: CalendarDays },
      { href: '/posts', label: 'All posts', Icon: FileText },
      { href: '/performance', label: 'Results', Icon: ChartColumn },
    ] },
    { title: 'What posts are made from', items: [
      { href: '/assets', label: 'Photos and videos', Icon: Images },
      { href: '/facts', label: 'Prices and facts', Icon: Tag },
      { href: '/sources', label: 'News sources', Icon: Newspaper },
      // Only the first drafting engine works from ideas a person approves.
      ...(brand.engine === 'v2' ? [] : [{ href: '/concepts', label: 'Photo ideas', Icon: Lightbulb }]),
    ] },
    { title: 'Setup', items: [{ href: '/brand', label: 'Brand settings', Icon: Settings }] },
  ];
}
const SYSTEM: Item[] = [
  { href: '/jobs', label: 'Automations', Icon: Timer },
  { href: '/activity', label: 'Activity log', Icon: Activity },
  { href: '/system', label: 'System', Icon: SlidersHorizontal },
];

/** What the browser tab says before the product's name. */
const NAMES: Record<string, string> = {
  review: 'Review', calendar: 'Calendar', posts: 'All posts', performance: 'Results', assets: 'Photos and videos', facts: 'Prices and facts',
  sources: 'News sources', concepts: 'Photo ideas', brand: 'Brand settings', brands: 'All brands', jobs: 'Automations', activity: 'Activity log',
};
const titleOf = (path: string) => {
  const name = path === '/' ? 'Home' : path === '/brands/new' ? 'Add a brand' : NAMES[path.split('/')[1]];
  return name ? `${name} | ` : '';
};

export default function Shell({ initial, children }: { initial: Data | null; children: ReactNode }) {
  const path = usePathname();
  const [data, setData] = useState<Data | null>(initial);
  const [failed, setFailed] = useState('');
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState<Toast | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const answer = useRef<(yes: boolean) => void>(() => {});
  const known = data?.brands.find((b) => b.id === data.current);

  // Before the screens below run their own requests, which must name this brand.
  if (typeof window !== 'undefined' && data) setPageBrand(data.current);

  const reload = useCallback(async () => {
    const reply = await api<Data>('/api/brands/overview');
    if (reply.ok) {
      setData(reply.data);
      setFailed('');
    } else setFailed(reply.error);
  }, []);

  useEffect(() => {
    if (!initial) reload();
  }, [initial, reload]);

  useEffect(() => setMenu(false), [path]);

  useEffect(() => {
    document.title = `${titleOf(path)}${PRODUCT_FULL}`;
  }, [path]);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), toast.bad || toast.action ? 9000 : 5000);
    return () => clearTimeout(timer);
  }, [toast]);

  const open = useCallback(async (id: string, to = '/') => {
    const reply = await api('/api/brands/select', { method: 'POST', body: { id } });
    if (!reply.ok) return setToast({ text: reply.error, bad: true });
    window.location.assign(to); // every screen loads its own data, so start it afresh
  }, []);

  const ask = useCallback((next: Question) => new Promise<boolean>((resolve) => {
    answer.current = resolve;
    setQuestion(next);
  }), []);
  const reply = (yes: boolean) => {
    setQuestion(null);
    answer.current(yes);
  };

  const value = useMemo(
    () => (known && data ? { brand: known, brands: data.brands, reload, open, toast: setToast, ask } : null),
    [known, data, reload, open, ask],
  );

  if (!value || !known) {
    if (!failed && !data) return <FrameSkeleton />;
    return (
      <main id="main" className="mx-auto flex max-w-md flex-col items-start gap-4 px-4 pt-24">
        <h1 className="text-2xl font-semibold">The dashboard cannot load your brands</h1>
        <p className="text-sm text-muted">{failed || 'The chosen brand was not found.'} If this stays, check that the database is running and DATABASE_URL is set.</p>
        <Button onClick={reload}>Try again</Button>
      </main>
    );
  }

  const back = colorOf(known.primaryColor);
  const ink = inkOn(back);
  const here = (href: string) => (href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`));
  const groups = places(known);
  const others = value.brands.filter((b) => b.id !== known.id && b.status !== 'archived').reduce((sum, b) => sum + b.waiting, 0);

  // The menu is on the brand's deep colour at the side, and on white in the phone's window.
  const link = ({ href, label, Icon, count }: Item, side: boolean) => (
    <li key={href}>
      <Link href={href} aria-current={here(href) ? 'page' : undefined}
        className={`flex items-center gap-3 rounded-md px-3 text-sm ${side ? 'min-h-8' : 'min-h-11'} ${here(href) ? `font-semibold text-dark ${side ? 'bg-white' : 'bg-canvas'}` : side ? 'text-white hover:bg-white/10' : 'text-dark/80 hover:bg-canvas hover:text-dark'}`}>
        <Icon aria-hidden size={18} className="shrink-0" />
        <span className="min-w-0 flex-1">{label}</span>
        {count ? <Count n={count} /> : null}
      </Link>
    </li>
  );
  const nav = (side: boolean) => (
    <>
      {groups.map((group, i) => (
        <div key={i}>
          {group.title && <h2 className={`px-3 pb-1 text-xs ${side ? 'pt-2 text-white/75' : 'pt-4 text-muted'}`}>{group.title}</h2>}
          <ul>{group.items.map((item) => link(item, side))}</ul>
        </div>
      ))}
      <div className={`border-t ${side ? 'mt-2 border-white/15' : 'mt-4 border-line pt-2'}`}>
        <h2 className={`px-3 pb-1 text-xs ${side ? 'pt-2' : 'pt-3'} ${side ? 'text-white/75' : 'text-muted'}`}>For all brands</h2>
        <ul>
          {link({ href: '/brands', label: 'All brands', Icon: Store, count: others || undefined }, side)}
          {SYSTEM.map((item) => link(item, side))}
        </ul>
      </div>
    </>
  );
  const brandButton = (compact: boolean) => (
    <button type="button" onClick={() => setPicking(true)} style={{ background: back, color: ink }}
      className={`flex w-full items-center gap-3 text-left ${compact ? 'min-h-14 px-4 py-2' : 'px-4 py-3.5'}`}>
      <BrandMark name={known.name} color={known.primaryColor} logo={known.logoUrl} size={compact ? 36 : 44} />
      <span className="min-w-0 flex-1">
        <span className={`block text-base font-semibold leading-tight ${compact ? 'truncate' : 'line-clamp-2'}`}>{known.name}</span>
        <span className="block text-xs">Switch brand</span>
      </span>
      <ChevronsUpDown aria-hidden size={18} className="shrink-0" />
    </button>
  );

  return (
    <Context.Provider value={value}>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-white">Skip to main content</a>
      <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_minmax(0,1fr)]">
        <aside className="hidden lg:block" style={{ background: deep(back) }}>
          <div className="sticky top-0 flex h-dvh flex-col">
            {brandButton(false)}
            <nav aria-label="Main" className="thin-bar min-h-0 flex-1 overflow-y-auto p-2">{nav(true)}</nav>
            <div className="border-t border-white/15 px-4 py-3 text-white"><Logo /></div>
          </div>
        </aside>
        <header className="sticky top-0 z-30 lg:hidden">{brandButton(true)}</header>
        <main id="main" className="mx-auto w-full max-w-6xl px-4 pb-28 pt-5 sm:px-6 lg:px-8 lg:pb-16 lg:pt-8">
          {known.status === 'archived' && <p className="mb-5 rounded-md bg-warn-soft px-4 py-3 text-sm text-warn">This brand is archived. Nothing is drafted or published. <Link href="/brand#status" className="font-semibold underline">Restore it in Brand settings</Link>.</p>}
          {known.status !== 'archived' && known.publishingPaused && <p className="mb-5 rounded-md bg-warn-soft px-4 py-3 text-sm text-warn">Publishing is paused for this brand. Approved posts wait. <Link href="/brand#status" className="font-semibold underline">Resume it in Brand settings</Link>.</p>}
          {children}
        </main>
      </div>

      {/* Not while adding a brand: one stray tap would lose the form. That page has its own Cancel. */}
      {path !== '/brands/new' && <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-light pb-[env(safe-area-inset-bottom)] lg:hidden">
        <ul className="grid grid-cols-5">
          {[groups[0].items[0], groups[0].items[1], groups[0].items[2], { ...groups[1].items[0], label: 'Photos' }].map(({ href, label, Icon, count }) => (
            <li key={href}>
              <Link href={href} aria-current={here(href) ? 'page' : undefined} aria-label={count ? `${label}, ${count} waiting` : undefined}
                className={`flex min-h-14 flex-col items-center justify-center gap-0.5 border-t-[3px] text-xs ${here(href) ? 'border-dark font-semibold text-dark' : 'border-transparent text-muted'}`}>
                <span className="relative"><Icon aria-hidden size={20} />{count ? <span className="absolute -right-5 -top-2"><Count n={count} /></span> : null}</span>
                {label}
              </Link>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => setMenu(true)} aria-expanded={menu} className="flex min-h-14 w-full flex-col items-center justify-center gap-0.5 border-t-[3px] border-transparent text-xs text-muted">
              <Menu aria-hidden size={20} />More
            </button>
          </li>
        </ul>
      </nav>}

      {menu && <Dialog title="Go to" onClose={() => setMenu(false)}><nav aria-label="Everything" onClick={() => setMenu(false)}>{nav(false)}</nav><div className="border-t border-line pt-4"><Logo /></div></Dialog>}
      {picking && (
        <Dialog title="Switch brand" onClose={() => setPicking(false)}>
          <ul className="flex flex-col gap-1">
            {value.brands.filter((b) => b.status !== 'archived' || b.id === known.id).map((b) => (
              <li key={b.id}>
                <button type="button" aria-current={b.id === known.id || undefined}
                  onClick={() => (b.id === known.id ? setPicking(false) : open(b.id, path.startsWith('/brands') || path === '/concepts' ? '/' : path))}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-canvas ${b.id === known.id ? 'bg-canvas' : ''}`}>
                  <BrandMark name={b.name} color={b.primaryColor} logo={b.logoUrl} />
                  <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{b.name}</span>
                    <span className="block text-xs text-muted">{b.id === known.id ? 'You are here' : b.waiting ? `${b.waiting} to review` : 'Nothing to review'}</span></span>
                  {b.waiting ? <Count n={b.waiting} /> : null}
                </button>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2 border-t border-line pt-4" onClick={() => setPicking(false)}>
            <Link href="/brands" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-dark/25 px-4 text-sm font-semibold hover:bg-canvas">See all brands</Link>
            <Link href="/brands/new" className="inline-flex min-h-11 items-center gap-2 rounded-md border border-dark/25 px-4 text-sm font-semibold hover:bg-canvas"><Plus aria-hidden size={16} />Add a brand</Link>
          </div>
        </Dialog>
      )}
      {question && (
        <Dialog title={question.title} onClose={() => reply(false)}>
          <p className="text-sm leading-relaxed text-dark">{question.text}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button kind="plain" onClick={() => reply(false)}>Cancel</Button>
            <Button kind={question.danger ? 'danger' : 'primary'} onClick={() => reply(true)}>{question.yes}</Button>
          </div>
        </Dialog>
      )}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4 lg:bottom-6">
        {toast && (
          <div className={`pointer-events-auto flex max-w-lg items-center gap-3 rounded-md py-1 pl-4 pr-1 text-sm text-white ${toast.bad ? 'bg-bad' : 'bg-primary'}`}>
            <span className="py-2">{toast.text}</span>
            {toast.action && <button type="button" onClick={() => { toast.action!.run(); setToast(null); }} className="min-h-11 px-2 font-semibold underline">{toast.action.label}</button>}
            <button type="button" aria-label="Dismiss" onClick={() => setToast(null)} className="flex h-11 w-11 items-center justify-center"><X aria-hidden size={16} /></button>
          </div>
        )}
      </div>
    </Context.Provider>
  );
}
