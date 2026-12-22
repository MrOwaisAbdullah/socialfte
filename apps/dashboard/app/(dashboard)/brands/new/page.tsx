'use client';

// Adding a brand, one question at a time. Nothing is saved until the last step.
import { useEffect, useMemo, useState } from 'react';
import { Colors, Language, LineOfBusiness, LogoPicker, PlatformChoice, TimeZone, TypeStyle } from '@/components/brands/fields';
import Sample from '@/components/brands/Sample';
import { useShell } from '@/components/shell/Shell';
import { Button, ButtonLink, Field, INPUT, PageHead } from '@/components/ui';
import { api } from '@/lib/api';

const STEPS = ['The business', 'Its look', 'Where it posts'];
const START = {
  name: '', vertical: '', about: '', phone: '', website: '', primaryColor: '#14315C', accentColor: '#F2A541', fontPair: 'modern',
  captionLanguage: 'english', timezone: 'Asia/Karachi', targetPlatforms: ['instagram', 'facebook'],
};

export default function NewBrandPage() {
  const { brands, open } = useShell();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(START);
  const [logo, setLogo] = useState<File | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (change: Partial<typeof START>) => { setForm((now) => ({ ...now, ...change })); setError(''); };

  useEffect(() => {
    set({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
  }, []);
  const logoUrl = useMemo(() => (logo ? URL.createObjectURL(logo) : ''), [logo]);
  useEffect(() => () => { if (logoUrl) URL.revokeObjectURL(logoUrl); }, [logoUrl]);
  const sample = useMemo(() => ({ ...form, logoUrl }), [form, logoUrl]);

  function missing(): string {
    if (step === 0) {
      if (!form.name.trim()) return 'Give the brand a name.';
      if (brands.some((b) => b.name.toLowerCase() === form.name.trim().toLowerCase())) return 'You already have a brand with this name.';
      if (!form.vertical.trim()) return 'Choose the kind of business.';
      if (!form.about.trim()) return 'Say what it sells. One sentence is enough.';
    }
    if (step === 1 && [form.primaryColor, form.accentColor].some((c) => !/^#[0-9a-f]{6}$/i.test(c))) return 'A colour code looks like #1B4332.';
    if (step === 2 && form.targetPlatforms.length === 0) return 'Choose at least one platform.';
    return '';
  }

  async function next() {
    const problem = missing();
    if (problem) return setError(problem);
    if (step < STEPS.length - 1) {
      setStep(step + 1);
      return window.scrollTo(0, 0);
    }
    setBusy(true);
    // The first engine was made for one furniture brand, so new brands start on the second.
    const made = await api<{ id: string }>('/api/brands', { method: 'POST', body: { ...form, newEngine: true } });
    if (!made.ok) {
      setBusy(false);
      return setError(made.error);
    }
    if (logo) {
      const body = new FormData();
      body.append('file', logo);
      // The brand exists by now. Home still asks for a look if this fails.
      await api(`/api/brands/${made.data.id}/logo`, { method: 'POST', body });
    }
    await open(made.data.id, '/');
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHead title="Add a brand" intro="Three short steps. You can change everything later in Brand settings." action={<ButtonLink kind="plain" href="/brands">Cancel</ButtonLink>} />
      <ol className="grid grid-cols-3 gap-2">
        {STEPS.map((title, i) => (
          <li key={title} aria-current={i === step ? 'step' : undefined} className={`border-t-4 pt-2 text-sm ${i <= step ? 'border-dark' : 'border-line'} ${i === step ? 'font-semibold text-dark' : 'text-muted'}`}>
            {i < step ? <button type="button" onClick={() => setStep(i)} className="min-h-11 text-left underline underline-offset-4">{i + 1}. {title}</button> : <span className="inline-flex min-h-11 items-center">{i + 1}. {title}</span>}
          </li>
        ))}
      </ol>

      <form noValidate onSubmit={(e) => { e.preventDefault(); next(); }} className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex flex-col gap-6 rounded-lg border border-line bg-light p-4 sm:p-6">
          {step === 0 && (
            <>
              <Field label="Brand name"><input autoFocus value={form.name} maxLength={80} onChange={(e) => set({ name: e.target.value })} className={INPUT} /></Field>
              <LineOfBusiness value={form.vertical} onChange={(vertical) => set({ vertical })} />
              <Field label="What does it sell, and to whom?" hint="Plain words. Topics and captions are built on this.">
                <textarea rows={3} maxLength={2000} value={form.about} onChange={(e) => set({ about: e.target.value })} placeholder="Solid wood beds and dining tables, made to order for homes in Karachi." className={INPUT} />
              </Field>
            </>
          )}
          {step === 1 && (
            <>
              <LogoPicker url={logoUrl} onPick={setLogo} />
              <Colors primary={form.primaryColor} accent={form.accentColor} onChange={set} />
              <TypeStyle value={form.fontPair} onChange={(fontPair) => set({ fontPair })} />
            </>
          )}
          {step === 2 && (
            <>
              <PlatformChoice value={form.targetPlatforms} onChange={(targetPlatforms) => set({ targetPlatforms })} />
              <div className="grid gap-4 sm:grid-cols-2">
                <Language value={form.captionLanguage} onChange={(captionLanguage) => set({ captionLanguage })} />
                <TimeZone value={form.timezone} onChange={(timezone) => set({ timezone })} />
                <Field label="Phone or WhatsApp (optional)" hint="Shown on posts"><input type="tel" value={form.phone} maxLength={40} onChange={(e) => set({ phone: e.target.value })} className={INPUT} /></Field>
                <Field label="Website (optional)" hint="Shown on posts"><input value={form.website} maxLength={120} onChange={(e) => set({ website: e.target.value })} className={INPUT} /></Field>
              </div>
              <p className="text-sm text-muted">You connect the accounts themselves after this. Drafts can be made and reviewed before that.</p>
            </>
          )}
          {error && <p role="alert" className="text-sm text-bad">{error}</p>}
          <div className="flex flex-wrap gap-2 border-t border-line pt-4">
            {step > 0 && <Button kind="plain" onClick={() => setStep(step - 1)}>Back</Button>}
            <Button type="submit" busy={busy}>{step < STEPS.length - 1 ? 'Continue' : 'Add brand'}</Button>
          </div>
        </div>
        <div className={`mx-auto w-full max-w-xs lg:sticky lg:top-8 ${step === 0 ? 'hidden lg:block' : ''}`}><Sample brand={sample} headline={form.name.trim() ? `Welcome to ${form.name.trim().slice(0, 30)}` : undefined} /></div>
      </form>
    </div>
  );
}
