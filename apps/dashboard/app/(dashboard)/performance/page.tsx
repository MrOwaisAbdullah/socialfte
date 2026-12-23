'use client';

import { useEffect, useState } from 'react';
import type { PostResult } from '@/app/api/results/route';
import { useShell } from '@/components/shell/Shell';
import { PanelSkeleton, RowsSkeleton } from '@/components/Skeleton';
import { ButtonLink, Empty, PageHead, Panel, Problem } from '@/components/ui';
import Thumb from '@/components/Thumb';
import { api } from '@/lib/api';
import { formatName, platformName } from '@/lib/platforms';
import { REJECT_REASONS } from '@/lib/reasons';
import type { summarize } from '@/lib/results';
import { day } from '@/lib/when';

type Data = { summary: ReturnType<typeof summarize>; rejected: { code: string; count: number }[]; posts: PostResult[] };
const percent = (value: number) => `${(value * 100).toFixed(1)}%`;
const NUMBERS = [['reach', 'People reached'], ['likes', 'Likes'], ['comments', 'Comments'], ['shares', 'Shares'], ['saves', 'Saves']] as const;

export default function ResultsPage() {
  const { brand } = useShell();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Data>('/api/results').then((r) => (r.ok ? setData(r.data) : setError(r.error)));
  }, []);

  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Results" intro="How published posts did. The numbers come from each platform every 6 hours." />
      {error && <Problem>{error}</Problem>}
      {!data && !error && <><PanelSkeleton what="what has worked" /><RowsSkeleton what="results" picture /></>}
      {data && data.posts.length === 0 && (
        <Empty title="No results yet" action={<ButtonLink href="/review" kind="plain">Go to review</ButtonLink>}>
          Results appear here a few hours after {brand.name}&apos;s first post goes out.
        </Empty>
      )}
      {data && data.posts.length > 0 && (
        <>
          <Panel title="What has worked">
            <div className="flex flex-col gap-3 text-sm leading-relaxed text-dark">
              {!data.summary.enough ? (
                <p>It is too early to say. {data.summary.have} of the {data.summary.need} posts needed have numbers. Until then, results do not change what gets planned.</p>
              ) : (
                <>
                  <p>On average {percent(data.summary.overall)} of the people reached liked, saved, commented or shared.</p>
                  <ul className="flex flex-col gap-2">
                    {data.summary.groups.map((g) => (
                      <li key={g.kind} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1">
                        <span><span className="font-medium first-letter:uppercase">{g.kind.replace(/_/g, ' ')}</span> {g.verdict}, over {g.posts} posts</span>
                        <span className="tabular-nums">{percent(g.rate)}</span>
                        <span aria-hidden className="col-span-2 h-1.5 bg-canvas"><span className="block h-full bg-accent" style={{ width: `${Math.min(100, (g.rate / data.summary.groups![0].rate) * 100)}%` }} /></span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {data.rejected.length > 0 && <p className="text-muted">Why drafts were rejected in the last 90 days: {data.rejected.map((r) => `${REJECT_REASONS[r.code] ?? r.code} ${r.count}`).join(', ')}.</p>}
            </div>
          </Panel>
          <ul className="flex flex-col divide-y divide-line rounded-xl border border-line bg-light">
            {data.posts.map((post) => (
              <li key={post.id} className="flex flex-wrap items-center gap-4 p-4 sm:flex-nowrap">
                <Thumb url={post.picture} className="h-16 w-16" />
                <div className="min-w-0 flex-1 basis-48">
                  <p className="line-clamp-2 text-sm text-dark">{post.caption || 'No caption'}</p>
                  <p className="mt-1 text-xs text-muted">{formatName(post.format)} on {platformName(post.platform)}{post.publishedAt && `, ${day(post.publishedAt, brand.timezone)}`}</p>
                  {post.error && <p className="mt-1 text-xs text-bad">The numbers could not be read: {post.error}</p>}
                </div>
                <dl className="grid w-full grid-cols-5 gap-2 text-right sm:w-auto sm:gap-5">
                  {NUMBERS.map(([key, label]) => (
                    <div key={key} className="flex flex-col-reverse">
                      <dt className="text-xs text-muted">{label === 'People reached' ? 'Reach' : label}</dt>
                      <dd className="text-sm font-semibold tabular-nums">{post[key]?.toLocaleString('en-GB') ?? '?'}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
