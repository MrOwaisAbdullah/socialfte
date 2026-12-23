'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { RowsSkeleton } from '@/components/Skeleton';
import { Button, Dialog, Empty, Field, INPUT, PageHead, Problem } from '@/components/ui';
import { api } from '@/lib/api';
import { FACT_KINDS } from '@/lib/fact-fields';
import { day } from '@/lib/when';

type Fact = { id: string; kind: string; subject: string | null; statement: string; validUntil: string | null };
type Kind = (typeof FACT_KINDS)[number];
const KINDS: Record<Kind, { label: string; plural: string; example: string }> = {
  price: { label: 'Price', plural: 'Prices', example: 'King size bed, Rs 85,000' },
  offer: { label: 'Offer', plural: 'Offers', example: '10% off all sofas until 31 March' },
  feature: { label: 'Feature', plural: 'Features', example: 'All beds are solid sheesham wood' },
  credential: { label: 'Licence or award', plural: 'Licences and awards', example: 'Registered with the Punjab Healthcare Commission' },
  result: { label: 'Result', plural: 'Results', example: 'Cut a client\'s page load time from 6 to 2 seconds' },
  testimonial: { label: 'Customer quote', plural: 'Customer quotes', example: '"Delivered on the day they promised." Sana, Lahore' },
  listing: { label: 'Listing', plural: 'Listings', example: '10 marla house in Bahria Town, 4 bedrooms' },
  event: { label: 'Event', plural: 'Events', example: 'Open day on 12 April, 10:00 to 16:00' },
  contact: { label: 'Contact or hours', plural: 'Contact and hours', example: 'Open Monday to Saturday, 11:00 to 20:00' },
};

export default function FactsPage() {
  const { brand, ask, toast, reload } = useShell();
  const [facts, setFacts] = useState<Fact[] | null>(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState<Kind | null>(null);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const reply = await api<Fact[]>('/api/facts');
    if (reply.ok) setFacts(reply.data);
    else setError(reply.error);
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget).entries());
    setBusy(true);
    const reply = await api('/api/facts', { method: 'POST', body });
    setBusy(false);
    if (!reply.ok) return setProblem(reply.error);
    setAdding(null);
    toast({ text: 'Fact added. New drafts can use it.' });
    await Promise.all([load(), reload()]);
  }

  async function end(fact: Fact) {
    if (!(await ask({ title: 'Stop using this fact?', text: `New drafts will not say "${fact.statement}". Posts already made do not change, so check the ones waiting.`, yes: 'Stop using it', danger: true }))) return;
    const reply = await api(`/api/facts/${fact.id}`, { method: 'DELETE' });
    toast(reply.ok ? { text: 'New drafts will not use it.' } : { text: reply.error, bad: true });
    await Promise.all([load(), reload()]);
  }

  const start = (kind: Kind) => { setProblem(''); setAdding(kind); };
  const current = (facts ?? []).filter((f) => !f.validUntil || new Date(f.validUntil) > new Date());
  return (
    <div className="flex flex-col gap-5">
      <PageHead title="Prices and facts" intro={`Posts for ${brand.name} may only state prices, offers and results written here. Anything else is left out or marked for you to check.`} action={<Button onClick={() => start('price')}>Add a fact</Button>} />
      {error && <Problem>{error}</Problem>}
      {!facts && !error && <RowsSkeleton what="facts" />}
      {facts && current.length === 0 && <Empty title="No facts yet" action={<Button kind="plain" onClick={() => start('price')}>Add a price</Button>}>Start with the prices of your three best sellers. Write each the way you would say it to a customer.</Empty>}
      {FACT_KINDS.filter((kind) => current.some((f) => f.kind === kind)).map((kind) => (
        <section key={kind} aria-label={KINDS[kind].plural}>
          <h2 className="mb-2 text-base font-semibold">{KINDS[kind].plural}</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-light">
            {current.filter((f) => f.kind === kind).map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-3 p-4 text-sm">
                <span className="min-w-0 flex-1 basis-60">{f.subject && <span className="block font-semibold">{f.subject}</span>}{f.statement}{f.validUntil && <span className="block text-muted">Until {day(f.validUntil, 'UTC')}</span>}</span>
                <Button kind="plain" onClick={() => end(f)}>Stop using</Button>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {adding && (
        <Dialog title="Add a fact" onClose={() => setAdding(null)}>
          <form onSubmit={add} className="flex flex-col gap-4">
            <Field label="What is it?"><select name="kind" value={adding} onChange={(e) => setAdding(e.target.value as Kind)} className={INPUT}>{FACT_KINDS.map((k) => <option key={k} value={k}>{KINDS[k].label}</option>)}</select></Field>
            <Field label="The fact" hint="In words you are happy to publish"><textarea name="statement" required maxLength={500} rows={3} placeholder={KINDS[adding].example} className={INPUT} /></Field>
            <Field label="Product or service it is about (optional)"><input name="subject" maxLength={120} className={INPUT} /></Field>
            {(adding === 'testimonial' || adding === 'result') && <Field label="Where is the permission to use this?" hint="For example: WhatsApp message from Sana, 3 March"><input name="consentRef" required maxLength={200} className={INPUT} /></Field>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="From (optional)"><input name="validFrom" type="date" className={INPUT} /></Field>
              <Field label={adding === 'offer' ? 'Ends on' : 'Until (optional)'}><input name="validUntil" type="date" className={INPUT} /></Field>
            </div>
            {problem && <p role="alert" className="text-sm text-bad">{problem}</p>}
            <Button type="submit" busy={busy}>Add fact</Button>
          </form>
        </Dialog>
      )}
    </div>
  );
}
