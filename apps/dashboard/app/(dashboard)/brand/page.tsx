'use client';

// Everything about the brand you are in. Each part is saved on its own.
import { ReactNode, useCallback, useEffect, useMemo, useState } from 'react';
import Accounts from '@/components/brands/Accounts';
import Posting, { type PostingValue } from '@/components/brands/Posting';
import AgentKeys from '@/components/brands/AgentKeys';
import { Colors, Language, LineOfBusiness, LogoPicker, TimeZone, TypeStyle } from '@/components/brands/fields';
import Sample from '@/components/brands/Sample';
import { useShell } from '@/components/shell/Shell';
import { FormSkeleton } from '@/components/Skeleton';
import { Button, Check, Field, INPUT, PageHead, Panel, Problem } from '@/components/ui';
import { api } from '@/lib/api';
import { pairOf } from '@/lib/brand-fields';
import { PLATFORMS } from '@/lib/platforms';

type Brand = Record<string, unknown> & {
  id: string; status: string; publishingPaused: boolean; targetPlatforms: string[] | null;
  voice: { guide?: string; reel_voice?: string; learn?: boolean; } | null;
  posting: PostingValue | null; caps: Record<string, number> | null;
};
type Values = Record<string, string | boolean>;

const PARTS = [['business', 'Business'], ['look', 'Look'], ['voice', 'Words and voice'], ['accounts', 'Platforms and accounts'], ['posting', 'Posting schedule'], ['drafting', 'Drafting'], ['agents', 'AI agents'], ['status', 'Pause or archive']];
const VOICES = [['', 'No voice, music only'], ['ur-PK-UzmaNeural', 'Uzma, Urdu'], ['ur-PK-AsadNeural', 'Asad, Urdu'], ['en-US-AvaNeural', 'Ava, English'], ['en-US-GuyNeural', 'Guy, English']];

function valuesOf(b: Brand): Values {
  const text = (key: string) => String(b[key] ?? '');
  return {
    name: text('name'), vertical: text('vertical'), about: text('about'), phone: text('phone'), website: text('website'), socialHandle: text('socialHandle'), timezone: text('timezone'),
    logoUrl: text('logoUrl'), primaryColor: text('primaryColor'), accentColor: text('accentColor'), fontPair: pairOf(b.fontHeading),
    captionLanguage: text('captionLanguage'), guide: b.voice?.guide ?? '', reelVoice: b.voice?.reel_voice ?? '',
    aiImages: Boolean(b.aiImages), learn: b.voice?.learn !== false, monthlyBudgetUsd: text('monthlyBudgetUsd'),
  };
}

export default function BrandPage() {
  const { brand: current, ask, toast, reload } = useShell();
  const [brand, setBrand] = useState<Brand | null>(null);
  const [edits, setEdits] = useState<Values>({}); // what is typed and not saved yet
  const [otherVoice, setOtherVoice] = useState(false);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const id = current.id;

  const load = useCallback(async () => {
    const reply = await api<{ brands: Brand[] }>('/api/brands');
    if (!reply.ok) return setError(reply.error);
    setBrand(reply.data.brands.find((b) => b.id === id) ?? null);
  }, [id]);
  useEffect(() => {
    load();
  }, [load]);
  const saved = useMemo<Values>(() => (brand ? valuesOf(brand) : {}), [brand]);
  const form = useMemo<Values>(() => ({ ...saved, ...edits }), [saved, edits]);
  const sample = useMemo(() => ({ ...brand, ...form }), [brand, form]);

  const ready = brand !== null;
  useEffect(() => {
    if (ready && window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView();
  }, [ready]);

  const text = (key: string) => String(form[key] ?? '');
  const set = (change: Values) => setEdits((now) => ({ ...now, ...change }));
  const patch = async (body: Record<string, unknown>, said: string) => {
    const reply = await api(`/api/brands/${id}`, { method: 'PATCH', body });
    toast(reply.ok ? { text: said } : { text: reply.error, bad: true });
    if (reply.ok) await Promise.all([load(), reload()]);
    return reply.ok;
  };

  if (error) return <Problem>{error}</Problem>;
  if (!brand) return <FormSkeleton what="the settings" />;

  const input = (key: string, more: React.ComponentProps<'input'> = {}) => <input value={text(key)} onChange={(e) => set({ [key]: e.target.value })} className={INPUT} {...more} />;
  /** The save row of one part. It wakes up when something in that part changed. */
  const save = (part: string, keys: string[], note?: ReactNode) => {
    const changed = keys.filter((key) => form[key] !== saved[key]);
    // Only this part's edits go. What is typed in another part stays.
    const clear = () => setEdits((now) => Object.fromEntries(Object.entries(now).filter(([key]) => !keys.includes(key))));
    return (
      <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <Button busy={busy === part} disabled={changed.length === 0} onClick={async () => {
          setBusy(part);
          if (await patch(Object.fromEntries(changed.map((key) => [key, form[key]])), 'Saved.')) clear();
          setBusy('');
        }}>Save changes</Button>
        {changed.length > 0 && <Button kind="plain" onClick={clear}>Undo changes</Button>}
        {note}
      </div>
    );
  };

  async function logo(file: File) {
    setBusy('logo');
    const body = new FormData();
    body.append('file', file);
    const reply = await api<{ logoUrl: string }>(`/api/brands/${id}/logo`, { method: 'POST', body });
    setBusy('');
    if (!reply.ok) return toast({ text: reply.error, bad: true });
    toast({ text: 'Logo saved.' });
    await Promise.all([load(), reload()]);
  }

  async function archive() {
    const back = brand!.status === 'archived';
    const sure = back || (await ask({ title: `Archive ${current.name}?`, text: 'Drafting and publishing stop, and it leaves your brand list. Its posts, photos and settings are kept, and you can restore it at any time.', yes: 'Archive brand', danger: true }));
    if (sure) await patch({ status: back ? 'active' : 'archived' }, back ? 'Brand restored.' : 'Brand archived.');
  }

  const other = otherVoice || !VOICES.some(([v]) => v === text('reelVoice'));
  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Brand settings" intro={`These belong to ${current.name} only.`} />
      <nav aria-label="Parts of this page" className="-mx-4 flex gap-1 overflow-x-auto border-b border-line px-4 sm:mx-0 sm:px-0">
        {PARTS.map(([key, label]) => <a key={key} href={`#${key}`} className="flex min-h-11 shrink-0 items-center rounded-t-md px-3 text-sm text-accent hover:bg-white">{label}</a>)}
      </nav>

      <Panel id="business" title="Business" intro="What it sells decides the topics. The contact lines are printed on posts.">
        <div className="flex flex-col gap-5">
          <Field label="Brand name" className="max-w-md">{input('name', { maxLength: 80 })}</Field>
          <LineOfBusiness value={text('vertical')} onChange={(vertical) => set({ vertical })} />
          <Field label="What does it sell, and to whom?"><textarea rows={3} maxLength={2000} value={text('about')} onChange={(e) => set({ about: e.target.value })} className={INPUT} /></Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Phone or WhatsApp">{input('phone', { type: 'tel', maxLength: 40 })}</Field>
            <Field label="Website">{input('website', { maxLength: 120 })}</Field>
            <Field label="Social handle">{input('socialHandle', { maxLength: 60, placeholder: '@yourbrand' })}</Field>
            <TimeZone value={text('timezone')} onChange={(timezone) => set({ timezone })} />
          </div>
        </div>
        {save('business', ['name', 'vertical', 'about', 'phone', 'website', 'socialHandle', 'timezone'])}
      </Panel>

      <Panel id="look" title="Look" intro="Every picture and reel is made in these colours and letters.">
        <div className="grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_16rem]">
          <div className="flex flex-col gap-6">
            <LogoPicker url={text('logoUrl')} busy={busy === 'logo'} onPick={logo} />
            <Colors primary={text('primaryColor')} accent={text('accentColor')} onChange={(change) => set(change as Values)} />
            <TypeStyle value={text('fontPair')} onChange={(fontPair) => set({ fontPair })} />
          </div>
          <div className="mx-auto w-full max-w-xs"><Sample brand={sample} surfaces /></div>
        </div>
        {save('look', ['primaryColor', 'accentColor', 'fontPair'])}
      </Panel>

      <Panel id="voice" title="Words and voice" intro="How captions and reels sound.">
        <div className="flex flex-col gap-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <Language value={text('captionLanguage')} onChange={(captionLanguage) => set({ captionLanguage })} />
            <Field label="Voice in reels" hint="Needs Azure Speech to be set up on the worker">
              <select value={other ? 'other' : text('reelVoice')} onChange={(e) => { setOtherVoice(e.target.value === 'other'); if (e.target.value !== 'other') set({ reelVoice: e.target.value }); }} className={INPUT}>
                {VOICES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}<option value="other">Another Azure voice</option>
              </select>
            </Field>
            {other && <Field label="Name of the voice" hint="As Azure writes it">{input('reelVoice', { maxLength: 60, placeholder: 'en-GB-SoniaNeural' })}</Field>}
          </div>
          <Field label="Brand guide" hint="How the brand talks, words to use and avoid. Put prices and offers under Prices and facts instead, where they can end on a date.">
            <textarea rows={8} maxLength={30000} value={text('guide')} onChange={(e) => set({ guide: e.target.value })} placeholder={'Friendly, never pushy. We say "made to order", not "custom". We do not use exclamation marks.'} className={INPUT} />
          </Field>
        </div>
        {save('voice', ['captionLanguage', 'reelVoice', 'guide'])}
      </Panel>

      <Accounts key={(brand.targetPlatforms ?? []).join()} brandId={id} chosen={brand.targetPlatforms ?? PLATFORMS.map((p) => p.id)} onSave={(targetPlatforms) => patch({ targetPlatforms }, 'Platforms saved.')} />

      <Posting key={JSON.stringify([brand.posting, brand.caps])} posting={brand.posting} caps={brand.caps} chosen={brand.targetPlatforms ?? PLATFORMS.map((p) => p.id)} onSave={(value) => patch(value, 'Schedule saved.')} />

      <Panel id="drafting" title="Drafting" intro="How the daily drafts are made. You still approve every one.">
        <div className="flex flex-col gap-1">
          <Check label="Make AI backgrounds when there is no photo" hint="Only for announcements, services and events, never to show a product. The text is added separately, and the draft is marked." checked={Boolean(form.aiImages)} onChange={(e) => set({ aiImages: e.target.checked })} />
          <Check label="Learn from my rejections, edits and results" checked={Boolean(form.learn)} onChange={(e) => set({ learn: e.target.checked })} />
          <Field label="Monthly limit for AI models, in US dollars" hint="Drafting stops for the month when it is reached. Empty means no limit." className="mt-3 max-w-xs">{input('monthlyBudgetUsd', { inputMode: 'decimal', placeholder: 'No limit' })}</Field>
        </div>
        {save('drafting', ['aiImages', 'learn', 'monthlyBudgetUsd'])}
      </Panel>

      <AgentKeys />

      <Panel id="status" title="Pause or archive">
        <ul className="flex flex-col divide-y divide-line text-sm">
          <li className="flex flex-wrap items-center justify-between gap-3 pb-4">
            <span className="max-w-lg"><span className="block font-semibold">{brand.publishingPaused ? 'Publishing is paused' : 'Publishing is on'}</span><span className="text-muted">Pausing holds approved posts back. Drafts are still made.</span></span>
            <Button kind="plain" onClick={() => patch({ publishingPaused: !brand.publishingPaused }, brand.publishingPaused ? 'Publishing is on again.' : 'Publishing is paused.')}>{brand.publishingPaused ? 'Resume publishing' : 'Pause publishing'}</Button>
          </li>
          <li className="flex flex-wrap items-center justify-between gap-3 pt-4">
            <span className="max-w-lg"><span className="block font-semibold">{brand.status === 'archived' ? 'This brand is archived' : 'Archive this brand'}</span><span className="text-muted">Stops everything for it and takes it off your list. Nothing is deleted.</span></span>
            <Button kind={brand.status === 'archived' ? 'primary' : 'danger'} onClick={archive}>{brand.status === 'archived' ? 'Restore brand' : 'Archive brand'}</Button>
          </li>
        </ul>
      </Panel>
    </div>
  );
}
