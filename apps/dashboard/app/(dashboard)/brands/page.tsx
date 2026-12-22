'use client';

import Link from 'next/link';
import { useState } from 'react';
import { Plus } from 'lucide-react';
import Health from '@/components/review/Health';
import BrandMark from '@/components/shell/BrandMark';
import { useShell } from '@/components/shell/Shell';
import Thumb from '@/components/Thumb';
import { Button, ButtonLink, Empty, INPUT, PageHead, Tag } from '@/components/ui';
import type { BrandOverview } from '@/lib/overview';
import { platformName } from '@/lib/platforms';
import { setupSteps } from '@/lib/setup-steps';
import { colorOf, when } from '@/lib/when';

function status(b: BrandOverview) {
  if (b.status === 'archived') return <Tag>Archived</Tag>;
  if (b.publishingPaused || b.status === 'paused') return <Tag tone="warn">Paused</Tag>;
  if (b.problems) return <Tag tone="bad">{b.problems} failed</Tag>;
  const steps = setupSteps(b);
  const done = steps.filter((s) => s.done).length;
  return done < steps.length ? <Tag tone="info">Setup {done} of {steps.length}</Tag> : <Tag tone="ok">Running</Tag>;
}

export default function BrandsPage() {
  const { brand, brands, open } = useShell();
  const [search, setSearch] = useState('');
  const [archived, setArchived] = useState(false);
  const old = brands.filter((b) => b.status === 'archived').length;
  // Whatever needs a person comes first.
  const shown = brands
    .filter((b) => (b.status === 'archived') === archived && b.name.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a, b) => b.waiting + b.problems - (a.waiting + a.problems));

  return (
    <div className="flex flex-col gap-6">
      <PageHead title={archived ? 'Archived brands' : 'All brands'} intro="Each brand has its own posts, photos, facts and accounts. Open one to work on it."
        action={<ButtonLink href="/brands/new"><Plus aria-hidden size={16} />Add a brand</ButtonLink>} />
      <Health />
      {brands.length > 6 && <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Find a brand" aria-label="Find a brand" className={`${INPUT} max-w-xs`} />}
      {shown.length === 0 && <Empty title="No brand matches">Try another word, or add a brand.</Empty>}
      <ul className="grid gap-4 md:grid-cols-2">
        {shown.map((b) => (
          <li key={b.id} className="flex flex-col overflow-hidden rounded-xl border border-line bg-light">
            <div className="h-2" style={{ background: colorOf(b.primaryColor) }} />
            <div className="flex flex-1 flex-col gap-4 p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <BrandMark name={b.name} color={b.primaryColor} logo={b.logoUrl} size={48} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg font-semibold leading-tight">{b.name}</h2>
                  <p className="truncate text-sm text-muted">{b.vertical || 'Not described yet'}</p>
                </div>
                {status(b)}
              </div>
              <div className="flex items-stretch gap-4">
                <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-2 self-start text-sm">
                  <div><dt className="text-xs text-muted">To review</dt><dd className="text-xl font-semibold tabular-nums">{b.waiting}</dd></div>
                  <div><dt className="text-xs text-muted">Scheduled</dt><dd className="text-xl font-semibold tabular-nums">{b.scheduled}</dd></div>
                  <div className="col-span-2 text-muted">
                    <dt className="sr-only">Next post and accounts</dt>
                    <dd>{b.nextAt ? `Next post ${when(b.nextAt, b.timezone)}. ` : ''}{b.accounts.length ? `Connected: ${b.accounts.map((a) => platformName(a.platform)).join(', ')}.` : 'No account connected.'}</dd>
                  </div>
                </dl>
                {b.pictures.length > 0 && <div className="flex gap-1.5">{b.pictures.slice(0, 2).map((url) => <Thumb key={url} url={url} className="aspect-[4/5] h-24" />)}</div>}
              </div>
              <div className="mt-auto flex flex-wrap gap-2">
                {b.waiting > 0 && <Button onClick={() => open(b.id, '/review')}>Review {b.waiting}</Button>}
                <Button kind={b.waiting ? 'plain' : 'primary'} onClick={() => open(b.id, '/')}>{b.id === brand.id ? 'Go to Home' : 'Open'}</Button>
                <Button kind="plain" onClick={() => open(b.id, '/brand')}>Settings</Button>
              </div>
            </div>
          </li>
        ))}
        {!archived && !search && (
          <li><Link href="/brands/new" className="flex h-full min-h-32 flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed border-dark/25 p-5 text-center text-sm hover:border-dark/50 hover:bg-light">
            <Plus aria-hidden size={22} /><span className="font-semibold">Add a brand</span><span className="text-muted">Three short steps</span></Link></li>
        )}
      </ul>
      {(old > 0 || archived) && <div><Button kind="quiet" className="!px-0" onClick={() => setArchived(!archived)}>{archived ? 'Back to active brands' : `Show ${old} archived`}</Button></div>}
    </div>
  );
}
