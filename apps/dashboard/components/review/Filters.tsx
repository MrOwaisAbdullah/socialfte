'use client';

import { INPUT } from '@/components/ui';
import { PLATFORMS, platformName, POST_TYPES } from '@/lib/platforms';

export type Filter = { platform: string; type: string; day: string };
export const NO_FILTER: Filter = { platform: '', type: '', day: '' };
export const filterQuery = (f: Filter) => new URLSearchParams(Object.entries(f).filter(([, value]) => value)).toString();
/** The filter in words, to follow "posts to review". */
export const filterWords = (f: Filter) => [
  f.type && `, ${POST_TYPES.find((t) => t.id === f.type)!.name.toLowerCase()} only`, f.platform && ` for ${platformName(f.platform)}`, f.day && ', set for today',
].filter(Boolean).join('');

/** `days` for a list of scheduled posts, which are the only ones with a day. */
export default function Filters({ value, onChange, days = false }: { value: Filter; onChange: (next: Filter) => void; days?: boolean }) {
  const pick = (key: keyof Filter, label: string, any: string, options: { id: string; name: string }[]) => (
    <select value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} aria-label={label} className={`${INPUT} min-w-0 sm:!w-auto ${key === 'day' ? 'col-span-2' : ''} ${value[key] ? '!border-dark font-semibold' : ''}`}>
      <option value="">{any}</option>
      {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
    </select>
  );
  return (
    <div role="group" aria-label="Filter the posts" className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap">
      {pick('platform', 'Platform', 'All platforms', PLATFORMS)}
      {pick('type', 'Type', 'All types', POST_TYPES)}
      {days && pick('day', 'Day', 'Any day', [{ id: 'today', name: 'Today and overdue' }])}
    </div>
  );
}
