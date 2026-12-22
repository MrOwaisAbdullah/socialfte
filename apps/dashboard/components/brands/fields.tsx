'use client';

// The parts of the brand form that the guided setup and Brand settings share.
import { useState } from 'react';
import { Check as Tick, Upload } from 'lucide-react';
import { Field, INPUT } from '@/components/ui';
import { FONT_PAIRS } from '@/lib/brand-fields';
import { PLATFORMS } from '@/lib/platforms';

/** The words a pack is found by (apps/worker/verticals/*.yaml) are inside each value. */
export const LINES: { value: string; label: string; example: string }[] = [
  { value: 'Shop', label: 'Shop or products', example: 'Furniture, clothing, electronics' },
  { value: 'Digital services agency', label: 'Digital services', example: 'Websites, marketing, design' },
  { value: 'SaaS', label: 'Software product', example: 'Apps, subscriptions' },
  { value: 'Beauty', label: 'Beauty', example: 'Salon, spa, cosmetics' },
  { value: 'Health clinic', label: 'Health', example: 'Clinic, dentist, pharmacy' },
  { value: 'Institute', label: 'Institute', example: 'School, academy, coaching' },
  { value: 'Real estate', label: 'Real estate', example: 'Agents, builders, housing' },
  { value: 'News', label: 'News', example: 'News page, magazine' },
  { value: 'Facts page', label: 'Facts and knowledge', example: 'Trivia, education page' },
];

export function Choice({ name, checked, onChange, title, text, type = 'radio' }: { name: string; checked: boolean; onChange: () => void; title: string; text?: string; type?: 'radio' | 'checkbox' }) {
  return (
    <label className={`relative flex min-h-14 cursor-pointer items-start gap-3 rounded-md border p-3 text-sm focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent ${checked ? 'border-dark bg-canvas ring-1 ring-inset ring-dark' : 'border-line bg-white hover:border-dark/50'}`}>
      <input type={type} name={name} checked={checked} onChange={onChange} className="sr-only" />
      <span className="min-w-0 flex-1"><span className="block font-semibold text-dark">{title}</span>{text && <span className="mt-0.5 block text-xs leading-relaxed text-muted">{text}</span>}</span>
      <Tick aria-hidden size={18} className={checked ? 'text-dark' : 'invisible'} />
    </label>
  );
}

export function LineOfBusiness({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const known = LINES.some((l) => l.value === value);
  const [other, setOther] = useState(Boolean(value) && !known);
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium">What kind of business is it?</legend>
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-3">
        {LINES.map((l) => <Choice key={l.value} name="line" checked={!other && value === l.value} onChange={() => { setOther(false); onChange(l.value); }} title={l.label} text={l.example} />)}
        <Choice name="line" checked={other} onChange={() => { setOther(true); onChange(''); }} title="Something else" text="Describe it in a few words" />
      </div>
      {other && <Field label="Kind of business"><input value={value} maxLength={80} onChange={(e) => onChange(e.target.value)} placeholder="Wedding photography" className={INPUT} /></Field>}
    </fieldset>
  );
}

export function PlatformChoice({ value, onChange }: { value: string[]; onChange: (value: string[]) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Where should it post?</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {PLATFORMS.map((p) => (
          <Choice key={p.id} type="checkbox" name="platforms" title={p.name} text={p.posts} checked={value.includes(p.id)}
            onChange={() => onChange(value.includes(p.id) ? value.filter((v) => v !== p.id) : [...value, p.id])} />
        ))}
      </div>
    </fieldset>
  );
}

const PALETTES: [string, string, string][] = [
  ['Forest', '#1B4332', '#C9A227'], ['Navy', '#14315C', '#F2A541'], ['Plum', '#5B2A4E', '#E8A0A8'], ['Teal', '#0B5D5E', '#F26B4E'],
  ['Brick', '#8C2F24', '#E7B566'], ['Royal', '#2B3FB8', '#22B8A6'], ['Charcoal', '#26292E', '#E4572E'], ['Berry', '#A3195B', '#F6B73C'],
];

export function Colors({ primary, accent, onChange }: { primary: string; accent: string; onChange: (change: { primaryColor?: string; accentColor?: string }) => void }) {
  const pick = (label: string, key: 'primaryColor' | 'accentColor', value: string, hint: string) => (
    <Field label={label} hint={hint}>
      <span className="flex gap-2">
        <input type="color" aria-label={`Pick the ${label.toLowerCase()}`} value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#4b5b6b'} onChange={(e) => onChange({ [key]: e.target.value })} className="h-11 w-14 shrink-0 cursor-pointer rounded-md border border-dark/30 bg-white p-1" />
        <input value={value} onChange={(e) => onChange({ [key]: e.target.value.trim() })} placeholder="#1B4332" maxLength={7} spellCheck={false} aria-label={`${label} as a code`} className={INPUT} />
      </span>
    </Field>
  );
  return (
    <div className="flex flex-col gap-4">
      <div className="grid gap-4 sm:grid-cols-2">
        {pick('Main colour', 'primaryColor', primary, 'The colour people know the brand by')}
        {pick('Second colour', 'accentColor', accent, 'Used in small amounts, for prices and buttons')}
      </div>
      <div>
        <p className="mb-1.5 text-sm text-muted">No colours yet? Start from one of these.</p>
        <div className="flex flex-wrap gap-2">
          {PALETTES.map(([name, one, two]) => (
            <button key={name} type="button" onClick={() => onChange({ primaryColor: one, accentColor: two })} aria-pressed={primary.toLowerCase() === one.toLowerCase() && accent.toLowerCase() === two.toLowerCase()}
              className="flex min-h-11 items-center gap-2 rounded-md border border-line bg-white px-3 text-sm hover:border-dark/50 aria-pressed:border-dark">
              <span aria-hidden className="flex overflow-hidden rounded-sm"><span className="h-5 w-5" style={{ background: one }} /><span className="h-5 w-2.5" style={{ background: two }} /></span>{name}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function TypeStyle({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-medium">Type style on posts</legend>
      <div className="grid grid-cols-2 gap-2">
        {Object.entries(FONT_PAIRS).map(([key, pair]) => (
          <label key={key} className={`cursor-pointer rounded-md border p-3 focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-accent ${value === key ? 'border-dark bg-canvas ring-1 ring-inset ring-dark' : 'border-line bg-white hover:border-dark/50'}`}>
            <input type="radio" name="type" checked={value === key} onChange={() => onChange(key)} className="sr-only" />
            <span className="block text-2xl leading-tight" style={{ fontFamily: pair.heading }}>Good things</span>
            <span className="mt-1 block text-xs text-muted">{pair.label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function LogoPicker({ url, onPick, busy }: { url: string; onPick: (file: File) => void; busy?: boolean }) {
  return (
    <div className="flex flex-col gap-1.5 text-sm">
      <span className="font-medium">Logo</span>
      <div className="flex items-center gap-3">
        {url && (
          <span className="flex h-16 w-24 items-center justify-center rounded border border-line bg-white p-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt="Your logo" className="max-h-full max-w-full object-contain" />
          </span>
        )}
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-dark/25 bg-white px-4 font-semibold hover:bg-canvas focus-within:outline focus-within:outline-[3px] focus-within:outline-accent">
          <Upload aria-hidden size={16} />{busy ? 'Uploading' : url ? 'Change logo' : 'Choose a file'}
          <input type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} className="sr-only" onChange={(e) => { const file = e.target.files?.[0]; if (file) onPick(file); e.target.value = ''; }} />
        </label>
      </div>
      <span className="text-xs text-muted">PNG with a clear background works best. Without a logo, the name is written out.</span>
    </div>
  );
}

export const LANGUAGES = [['roman-urdu-english', 'Roman Urdu and English'], ['english', 'English'], ['urdu', 'Urdu']] as const;

export function Language({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <Field label="Language of the captions">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
        {!value && <option value="">Choose a language</option>}
        {LANGUAGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
    </Field>
  );
}

export function TimeZone({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const zones = Intl.supportedValuesOf('timeZone');
  return (
    <Field label="Time zone" hint="Posting times are in this zone">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={INPUT}>
        {(zones.includes(value) ? zones : [value, ...zones]).map((z) => <option key={z} value={z}>{z.replace(/_/g, ' ')}</option>)}
      </select>
    </Field>
  );
}
