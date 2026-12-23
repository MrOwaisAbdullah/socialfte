// What a screen looks like before its data arrives: the same shapes in the same
// places, so nothing jumps when the real content takes over.
import { ReactNode } from 'react';

export const Bar = ({ className = '' }: { className?: string }) => <span className={`skeleton block rounded ${className}`} />;
const times = (n: number) => Array.from({ length: n }, (_, i) => i);
const CARD = 'rounded-xl border border-line bg-light';

/** Says "Loading …" to a screen reader and shows it nothing else. */
function Waiting({ what, className = '', children }: { what: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" data-skeleton={what}>
      <span className="sr-only">Loading {what}</span>
      <div aria-hidden className={className}>{children}</div>
    </div>
  );
}

/** Tiles of pictures with two lines under each. */
export function TilesSkeleton({ what, count = 8, shape = 'aspect-[4/5]', columns = 'sm:grid-cols-3 lg:grid-cols-4' }: { what: string; count?: number; shape?: string; columns?: string }) {
  return (
    <Waiting what={what} className={`grid grid-cols-2 gap-3 ${columns}`}>
      {times(count).map((i) => (
        <div key={i} className={`${CARD} overflow-hidden pb-4`}><Bar className={`w-full !rounded-none ${shape}`} /><Bar className="mx-3 mt-3 h-3.5 w-3/4" /><Bar className="mx-3 mt-2 h-3 w-1/2" /></div>
      ))}
    </Waiting>
  );
}

/** A list of lines, each with an action at its end. */
export function RowsSkeleton({ what, count = 5, picture = false }: { what: string; count?: number; picture?: boolean }) {
  return (
    <Waiting what={what} className={`${CARD} divide-y divide-line`}>
      {times(count).map((i) => (
        <div key={i} className="flex items-center gap-4 p-4">
          {picture && <Bar className="h-14 w-14 shrink-0" />}
          <div className="min-w-0 flex-1"><Bar className="h-3.5 w-1/3" /><Bar className="mt-2.5 h-3 w-2/3" /></div>
          <Bar className="h-11 w-24 shrink-0" />
        </div>
      ))}
    </Waiting>
  );
}

/** A picture beside words and buttons. */
export function PostSkeleton({ what, strip = false, count = 1, shape = 'aspect-[4/5]' }: { what: string; strip?: boolean; count?: number; shape?: string }) {
  return (
    <Waiting what={what} className="flex flex-col gap-5">
      {strip && <div className="flex gap-2 overflow-hidden p-1">{times(12).map((i) => <Bar key={i} className="h-16 w-14 shrink-0" />)}</div>}
      {times(count).map((i) => (
        <div key={i} className={`${CARD} grid gap-5 p-4 sm:p-6 md:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] md:gap-8`}>
          <Bar className={`w-full ${shape}`} />
          <div className="flex flex-col gap-3">
            <Bar className="h-3 w-1/4" /><Bar className="h-5 w-1/2" /><Bar className="mt-3 h-3.5 w-full" /><Bar className="h-3.5 w-11/12" /><Bar className="h-3.5 w-2/3" />
            <div className="mt-5 flex gap-2"><Bar className="h-11 w-44" /><Bar className="h-11 w-24" /></div>
          </div>
        </div>
      ))}
    </Waiting>
  );
}

export function WeekSkeleton() {
  return (
    <Waiting what="the week" className="grid gap-px overflow-hidden rounded-xl border border-line bg-line xl:grid-cols-7">
      {times(7).map((i) => (
        <div key={i} className="bg-light p-2.5 xl:min-h-64"><Bar className="my-2 h-3.5 w-14" />{i % 2 === 1 && <Bar className="mt-3 h-16 w-full xl:h-36" />}</div>
      ))}
    </Waiting>
  );
}

/** Panels of a form. */
export function FormSkeleton({ what }: { what: string }) {
  return (
    <Waiting what={what} className="flex flex-col gap-6">
      <div><Bar className="h-8 w-52" /><Bar className="mt-3 h-3.5 w-72 max-w-full" /></div>
      {times(2).map((i) => (
        <div key={i} className={`${CARD} p-4 sm:p-6`}>
          <Bar className="h-5 w-32" />
          <Bar className="mt-6 h-3.5 w-24" /><Bar className="mt-2 h-11 w-full max-w-md" />
          <div className="mt-6 grid grid-cols-2 gap-2 lg:grid-cols-3">{times(6).map((j) => <Bar key={j} className="h-16" />)}</div>
        </div>
      ))}
    </Waiting>
  );
}

export function PanelSkeleton({ what }: { what: string }) {
  return <Waiting what={what} className={`${CARD} p-4`}><Bar className="my-2 h-3.5 w-1/3" /><Bar className="mb-2 mt-3 h-3 w-2/3" /></Waiting>;
}

export function TotalsSkeleton() {
  return (
    <Waiting what="the totals" className={`${CARD} p-4 sm:p-6`}>
      <Bar className="h-3.5 w-44" />
      <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-5">{times(5).map((i) => <div key={i}><Bar className="h-8 w-20" /><Bar className="mt-2 h-3 w-16" /></div>)}</div>
    </Waiting>
  );
}

/** Any screen, while it is on its way. */
export function PageSkeleton() {
  return (
    <Waiting what="the page" className="flex flex-col gap-6">
      <div><Bar className="h-8 w-52" /><Bar className="mt-3 h-3.5 w-80 max-w-full" /></div>
      <div className={`${CARD} p-4 sm:p-6`}><Bar className="h-5 w-40" /><Bar className="mt-5 h-3.5 w-full" /><Bar className="mt-2.5 h-3.5 w-3/4" /></div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">{times(4).map((i) => <Bar key={i} className="aspect-[4/5] w-full" />)}</div>
    </Waiting>
  );
}

/** The whole window, before it is known which brand is open. */
export function FrameSkeleton() {
  return (
    <div className="lg:grid lg:min-h-dvh lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <div aria-hidden className="flex min-h-14 items-center gap-3 bg-dark px-4 py-3 lg:min-h-dvh lg:flex-col lg:items-stretch lg:gap-4">
        <div className="flex items-center gap-3 lg:mb-3"><span className="block h-9 w-9 rounded-md bg-white/15 lg:h-11 lg:w-11" /><span className="block h-4 w-32 rounded bg-white/15" /></div>
        {times(9).map((i) => <span key={i} className="hidden h-4 rounded bg-white/10 lg:block" style={{ width: `${55 + ((i * 17) % 35)}%` }} />)}
      </div>
      <main id="main" className="mx-auto w-full max-w-6xl px-4 pt-5 sm:px-6 lg:px-8 lg:pt-8"><PageSkeleton /></main>
    </div>
  );
}
