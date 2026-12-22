'use client';

// The few parts every screen is made of, so they look and behave the same.
import Link from 'next/link';
import { ComponentProps, ReactNode, useEffect, useRef } from 'react';
import { LoaderCircle, X } from 'lucide-react';
import { STATE_LABELS } from '@/lib/post-states';

export const INPUT =
  'min-h-11 w-full rounded-md border border-dark/30 bg-white px-3 py-2 text-base text-dark placeholder:text-muted sm:text-sm';

const KINDS = {
  primary: 'bg-primary text-white hover:bg-primary/90',
  good: 'bg-ok text-white hover:bg-ok/90',
  plain: 'border border-dark/25 bg-white text-dark hover:bg-canvas',
  danger: 'border border-bad/40 bg-white text-bad hover:bg-bad-soft',
  quiet: 'text-accent underline-offset-4 hover:underline',
};
type Kind = keyof typeof KINDS;
const buttonClass = (kind: Kind, extra = '') =>
  `inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${KINDS[kind]} ${extra}`;

export function Button({ kind = 'primary', busy, className, children, disabled, ...rest }: ComponentProps<'button'> & { kind?: Kind; busy?: boolean }) {
  return (
    <button type="button" {...rest} disabled={disabled || busy} aria-busy={busy || undefined} className={buttonClass(kind, className)}>
      {busy && <LoaderCircle aria-hidden size={16} className="animate-spin" />}
      {children}
    </button>
  );
}

export function ButtonLink({ kind = 'primary', className, ...rest }: ComponentProps<typeof Link> & { kind?: Kind }) {
  return <Link {...rest} className={buttonClass(kind, className as string)} />;
}

export function PageHead({ title, intro, action }: { title: string; intro?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold tracking-tight text-dark sm:text-3xl">{title}</h1>
        {intro && <p className="mt-1 text-sm leading-relaxed text-muted">{intro}</p>}
      </div>
      {action && <div className="flex flex-wrap gap-2">{action}</div>}
    </div>
  );
}

export function Panel({ title, intro, action, children, ...rest }: Omit<ComponentProps<'section'>, 'title'> & { title?: string; intro?: ReactNode; action?: ReactNode }) {
  return (
    <section {...rest} aria-label={title} className="scroll-mt-20 rounded-xl border border-line bg-light p-4 sm:p-6">
      {title && (
        <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-2xl">
            <h2 className="text-lg font-semibold text-dark">{title}</h2>
            {intro && <p className="mt-1 text-sm leading-relaxed text-muted">{intro}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Field({ label, hint, children, className = '' }: { label: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1.5 text-sm text-dark ${className}`}>
      <span className="font-medium">{label}</span>
      {children}
      {hint && <span className="text-xs leading-relaxed text-muted">{hint}</span>}
    </label>
  );
}

export function Check({ label, hint, ...rest }: ComponentProps<'input'> & { label: string; hint?: ReactNode }) {
  return (
    <label className="flex min-h-11 items-start gap-3 py-2 text-sm text-dark">
      <input type="checkbox" {...rest} className="mt-0.5 h-5 w-5 shrink-0 accent-[#16212C]" />
      <span>
        <span className="font-medium">{label}</span>
        {hint && <span className="mt-0.5 block leading-relaxed text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export function Tabs<T extends string>({ label, items, value, onChange }: { label: string; items: { id: T; label: string; count?: number; quiet?: boolean }[]; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="no-bar flex max-w-full gap-1 overflow-x-auto overflow-y-hidden border-b border-line">
      {items.map((item) => (
        <button key={item.id} type="button" aria-pressed={item.id === value} onClick={() => onChange(item.id)}
          className={`flex min-h-11 shrink-0 items-center gap-2 border-b-[3px] px-3 text-sm ${item.id === value ? 'border-dark font-semibold text-dark' : 'border-transparent text-muted hover:text-dark'}`}>
          {item.label}
          {item.count ? <Count n={item.count} quiet={item.quiet} /> : null}
        </button>
      ))}
    </div>
  );
}

/** `quiet` is for a number that asks nothing of anyone. */
export function Count({ n, quiet = false }: { n: number; quiet?: boolean }) {
  return <span className={`min-w-6 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold tabular-nums ${quiet ? 'bg-line text-dark' : 'bg-warn-soft text-warn'}`}>{n > 99 ? '99+' : n}</span>;
}

const TONES = { ok: 'bg-ok-soft text-ok', warn: 'bg-warn-soft text-warn', bad: 'bg-bad-soft text-bad', info: 'bg-info-soft text-info', none: 'bg-canvas text-muted' };
export type Tone = keyof typeof TONES;
export function Tag({ tone = 'none', children }: { tone?: Tone; children: ReactNode }) {
  return <span className={`inline-block whitespace-nowrap rounded px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

const STATE_TONES: Record<string, Tone> = {
  review: 'warn', tiktok_ready: 'warn', approved: 'info', publishing: 'info', render: 'info', published: 'ok', failed: 'bad', publish_unknown: 'bad',
};
export const StateTag = ({ state }: { state: string }) => <Tag tone={STATE_TONES[state]}>{STATE_LABELS[state] ?? state}</Tag>;

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-3 rounded-lg border border-dashed border-dark/25 p-6">
      <div className="max-w-xl">
        <p className="font-semibold text-dark">{title}</p>
        {children && <p className="mt-1 text-sm leading-relaxed text-muted">{children}</p>}
      </div>
      {action}
    </div>
  );
}

export const Loading = ({ what }: { what: string }) => (
  <p role="status" className="flex items-center gap-2 py-6 text-sm text-muted"><LoaderCircle aria-hidden size={16} className="animate-spin" />Loading {what}</p>
);

export const Problem = ({ children }: { children: ReactNode }) => (
  <p role="alert" className="rounded-md bg-bad-soft px-4 py-3 text-sm text-bad">{children}</p>
);

/** A window over the page. The browser keeps the keyboard inside it and closes it on Escape. */
export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    if (!dialog.open) dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => e.target === ref.current && onClose()}
      className={`m-auto max-h-[90dvh] w-[calc(100vw-2rem)] overflow-y-auto rounded-lg bg-light p-0 text-dark ${wide ? 'max-w-4xl' : 'max-w-md'}`}>
      <div className="flex flex-col gap-4 p-5">
        <div className="flex items-center justify-between gap-4">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 inline-flex h-11 w-11 items-center justify-center rounded-md hover:bg-canvas"><X aria-hidden size={20} /></button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
