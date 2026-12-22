'use client';

import { FormEvent, useState } from 'react';
import { Button, Dialog, Field, INPUT } from '@/components/ui';
import { api } from '@/lib/api';

const SHAPES = [
  ['every_n_minutes', 'Every few minutes'], ['every_n_hours', 'Every few hours'], ['hourly', 'Every hour'], ['daily', 'Every day'],
  ['every_n_days', 'Every few days'], ['weekly', 'Every week'], ['monthly', 'Every month'],
] as const;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const EVERY: Record<string, [string, number]> = { every_n_minutes: ['minutes', 59], every_n_hours: ['hours', 23], every_n_days: ['days', 27] };

export default function ScheduleEditor({ id, title, now, onClose, onSaved }: { id: string; title: string; now: string; onClose: () => void; onSaved: () => Promise<void> }) {
  const [shape, setShape] = useState<string>('daily');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const number = (key: string) => (form.has(key) ? { [key]: Number(form.get(key)) } : {});
    const [hour, minute] = String(form.get('time') ?? '0:0').split(':').map(Number);
    setBusy(true);
    const reply = await api(`/api/jobs/${id}/schedule`, {
      method: 'POST', body: { shape, ...number('n'), ...number('day_of_week'), ...number('day'), ...(form.has('time') ? { hour, minute } : {}), ...number('minute') },
    });
    setBusy(false);
    if (!reply.ok) return setError(reply.error);
    await onSaved();
  }

  const timed = ['every_n_hours', 'every_n_days', 'daily', 'weekly', 'monthly'].includes(shape);
  return (
    <Dialog title={title} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-4">
        <p className="text-sm text-muted">Now: {now}</p>
        <Field label="How often"><select value={shape} onChange={(e) => setShape(e.target.value)} className={INPUT}>{SHAPES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
        {EVERY[shape] && <Field label={`How many ${EVERY[shape][0]} between runs`}><input key={shape} name="n" type="number" min={1} max={EVERY[shape][1]} defaultValue={Math.min(15, EVERY[shape][1])} required className={INPUT} /></Field>}
        {shape === 'weekly' && <Field label="Day"><select name="day_of_week" defaultValue={1} className={INPUT}>{DAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}</select></Field>}
        {shape === 'monthly' && <Field label="Day of the month"><input name="day" type="number" min={1} max={28} defaultValue={1} required className={INPUT} /></Field>}
        {timed && <Field label={shape === 'every_n_hours' ? 'Counting from' : 'At'}><input name="time" type="time" defaultValue="04:00" required className={INPUT} /></Field>}
        {shape === 'hourly' && <Field label="Minutes past the hour"><input name="minute" type="number" min={0} max={59} defaultValue={0} required className={INPUT} /></Field>}
        {error && <p role="alert" className="text-sm text-bad">{error}</p>}
        <Button type="submit" busy={busy}>Save schedule</Button>
      </form>
    </Dialog>
  );
}
