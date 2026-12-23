'use client';

// How often the brand posts, when, and in what shape.
import { useState } from 'react';
import { Button, Check, Field, INPUT, Panel } from '@/components/ui';
import { PLATFORMS } from '@/lib/platforms';

export type PostingValue = { per_day?: number; times?: string[]; days?: number[]; shapes?: Record<string, string> };
type Saved = { posting: PostingValue; caps: Record<string, number> };

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DEFAULT_CAPS: Record<string, number> = { instagram: 2, facebook: 2, youtube_shorts: 1, tiktok: 3 };
const SHAPED = ['instagram', 'facebook'];

export default function Posting({ posting, caps, chosen, onSave }: { posting: PostingValue | null; caps: Record<string, number> | null; chosen: string[]; onSave: (value: Saved) => Promise<boolean> }) {
  const start = () => ({
    perDay: String(posting?.per_day ?? 1), times: posting?.times?.join(', ') ?? '', days: posting?.days ?? [1, 2, 3, 4, 5, 6, 7],
    shapes: posting?.shapes ?? {}, caps: Object.fromEntries(Object.keys(DEFAULT_CAPS).map((p) => [p, String(caps?.[p] ?? DEFAULT_CAPS[p])])),
  });
  const [form, setForm] = useState(start);
  const [changed, setChanged] = useState(false);
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<ReturnType<typeof start>>) => { setForm((now) => ({ ...now, ...change })); setChanged(true); };
  const platforms = PLATFORMS.filter((p) => chosen.includes(p.id));

  async function save() {
    setBusy(true);
    const times = form.times.split(/[,\s]+/).filter(Boolean).map((t) => t.padStart(5, '0'));
    const ok = await onSave({
      posting: { per_day: Number(form.perDay), times, days: form.days, shapes: form.shapes },
      caps: { ...caps, ...Object.fromEntries(Object.entries(form.caps).map(([p, n]) => [p, Number(n)])) },
    });
    setBusy(false);
    if (ok) setChanged(false);
  }

  return (
    <Panel id="posting" title="Posting schedule" intro="How often this brand posts and at what times. Posts you have already approved keep their time.">
      <div className="flex flex-col gap-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="New posts written each day" hint="Each waits for your approval. 1 to 10.">
            <input type="number" min={1} max={10} value={form.perDay} onChange={(e) => set({ perDay: e.target.value })} className={INPUT} />
          </Field>
          <Field label="Posting times" hint="24 hour times in your time zone, best first. Empty means 18:00, 12:00, 21:00.">
            <input value={form.times} onChange={(e) => set({ times: e.target.value })} placeholder="18:00, 12:00" className={INPUT} />
          </Field>
        </div>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">Days it posts on</legend>
          <div className="flex flex-wrap gap-x-5">
            {DAYS.map((day, i) => (
              <Check key={day} label={day} checked={form.days.includes(i + 1)}
                onChange={() => set({ days: form.days.includes(i + 1) ? form.days.filter((d) => d !== i + 1) : [...form.days, i + 1].sort() })} />
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-2 text-sm font-medium">Each platform</legend>
          <div className="flex flex-col gap-3">
            {platforms.map((p) => (
              <div key={p.id} className="grid items-end gap-3 sm:grid-cols-3">
                <span className="text-sm font-semibold sm:pb-3">{p.name}</span>
                <Field label="Most posts in a day">
                  <input type="number" min={1} max={25} value={form.caps[p.id]} onChange={(e) => set({ caps: { ...form.caps, [p.id]: e.target.value } })} className={INPUT} />
                </Field>
                {SHAPED.includes(p.id) ? (
                  <Field label="Shape of pictures">
                    <select value={form.shapes[p.id] ?? 'feed'} onChange={(e) => set({ shapes: { ...form.shapes, [p.id]: e.target.value } })} className={INPUT}>
                      <option value="feed">Portrait, 4:5 (1080 x 1350)</option>
                      <option value="square">Square, 1:1 (1080 x 1080)</option>
                    </select>
                  </Field>
                ) : <span className="text-sm text-muted sm:pb-3">Video, 9:16 (1080 x 1920)</span>}
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs leading-relaxed text-muted">Reels and short videos are always 9:16, which every platform asks for.</p>
        </fieldset>
      </div>
      <div className="mt-5 flex flex-wrap gap-3 border-t border-line pt-4">
        <Button busy={busy} disabled={!changed} onClick={save}>Save changes</Button>
        {changed && <Button kind="plain" onClick={() => { setForm(start()); setChanged(false); }}>Undo changes</Button>}
      </div>
    </Panel>
  );
}
