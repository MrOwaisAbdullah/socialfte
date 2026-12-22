'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { FONT_PAIRS, pairOf } from '@/lib/brand-fields';
import Sample from '@/components/brands/Sample';
import AgentKeys from '@/components/brands/AgentKeys';

type Brand = Record<string, unknown> & {
  id: string;
  name: string | null;
  slug: string;
  status: string;
  publishingPaused: boolean;
  voice: { guide?: string; reel_voice?: string; learn?: boolean; engine?: string } | null;
};
type Account = { id: string; platform: string; externalAccountId: string; displayName: string | null; expiresAt: string | null };

const FIELDS: [key: string, label: string, hint?: string][] = [
  ['name', 'Name'],
  ['vertical', 'Line of business', 'For example: dental clinic, software, furniture'],
  ['phone', 'Phone'],
  ['website', 'Website'],
  ['socialHandle', 'Social handle'],
  ['logoUrl', 'Logo address (https)'],
  ['primaryColor', 'Main colour', '#1a2b3c'],
  ['accentColor', 'Accent colour', '#1a2b3c'],
  ['timezone', 'Time zone', 'Asia/Karachi'],
  ['monthlyBudgetUsd', 'Monthly model budget in USD', 'Empty means no limit'],
];
const PLATFORMS = ['facebook', 'instagram', 'youtube_shorts', 'tiktok'];
const INPUT = 'min-h-11 w-full rounded-md border border-dark/20 bg-white px-3 py-2 font-body text-sm text-dark';
const BUTTON = 'min-h-11 rounded-md px-4 py-2 font-body text-sm font-medium disabled:opacity-50';

async function send(url: string, method: string, body: unknown): Promise<string | null> {
  try {
    const res = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (res.ok) return null;
    return ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? 'That did not work.';
  } catch {
    return 'Could not reach the server.';
  }
}

export default function BrandsPage() {
  const [brands, setBrands] = useState<Brand[]>([]);
  const [current, setCurrent] = useState('');
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const brand = brands.find((b) => b.id === current);

  const load = useCallback(async () => {
    const res = await fetch('/api/brands');
    if (!res.ok) return setMessage('Could not load the brands.');
    const data = await res.json();
    setBrands(data.brands);
    setCurrent(data.current);
    const list = await fetch(`/api/brands/${data.current}/accounts`);
    if (list.ok) setAccounts(await list.json());
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function run(url: string, method: string, body: unknown, done: string): Promise<boolean> {
    setBusy(true);
    const error = await send(url, method, body);
    setMessage(error ?? done);
    if (!error) await load();
    setBusy(false);
    return !error;
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!brand) return;
    const form = new FormData(event.currentTarget);
    const changes: Record<string, string | boolean> = {};
    for (const [key, value] of form.entries()) {
      const before = key === 'guide' ? (brand.voice?.guide ?? '')
        : key === 'reelVoice' ? (brand.voice?.reel_voice ?? '')
        : key === 'fontPair' ? pairOf(brand.fontHeading) : String(brand[key] ?? '');
      if (String(value) !== before) changes[key] = String(value);
    }
    const aiImages = form.has('aiImages');
    delete changes.aiImages;
    if (aiImages !== Boolean(brand.aiImages)) changes.aiImages = aiImages;
    const learn = form.has('learn');
    delete changes.learn;
    if (learn !== (brand.voice?.learn !== false)) changes.learn = learn;
    const newEngine = form.has('newEngine');
    delete changes.newEngine;
    if (newEngine !== (brand.voice?.engine === 'v2')) changes.newEngine = newEngine;
    if (Object.keys(changes).length === 0) return setMessage('Nothing changed.');
    await run(`/api/brands/${brand.id}`, 'PATCH', changes, 'Saved.');
  }

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const ok = await run('/api/brands', 'POST', { name: new FormData(form).get('name') }, 'Brand added. Choose it in the header.');
    if (ok) window.location.reload();
  }

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const body = Object.fromEntries(new FormData(form).entries());
    if (await run(`/api/brands/${current}/accounts`, 'POST', body, 'Account connected.')) form.reset();
  }

  return (
    <div className="flex flex-col gap-8">
      <div>
        <h1 className="font-heading text-3xl text-primary">Brands</h1>
        <p className="mt-1 font-body text-sm text-muted">
          These settings belong to the brand chosen in the header. Posts, assets and accounts are kept apart for each brand.
        </p>
      </div>
      <p role="status" className="min-h-5 font-body text-sm text-primary">{message}</p>

      {brand && (
        <form key={brand.id} onSubmit={save} className="flex flex-col gap-4 rounded-lg border border-line bg-light p-6">
          <h2 className="font-heading text-xl text-dark">{brand.name || brand.slug}</h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {FIELDS.map(([key, label, hint]) => (
              <label key={key} className="flex flex-col gap-1 font-body text-sm text-dark">
                {label}
                <input name={key} defaultValue={String(brand[key] ?? '')} placeholder={hint} className={INPUT} />
              </label>
            ))}
            <label className="flex flex-col gap-1 font-body text-sm text-dark">
              Type style on post images
              <select name="fontPair" defaultValue={pairOf(brand.fontHeading)} className={INPUT}>
                <option value="">Default</option>
                {Object.entries(FONT_PAIRS).map(([key, pair]) => <option key={key} value={key}>{pair.label}</option>)}
              </select>
            </label>
            <label className="flex min-h-11 items-center gap-2 font-body text-sm text-dark sm:col-span-2">
              <input type="checkbox" name="aiImages" className="h-4 w-4" defaultChecked={Boolean(brand.aiImages)} />
              Make AI background images for announcement, service and event posts that have no photo
            </label>
            <label className="flex flex-col gap-1 font-body text-sm text-dark">
              Caption language
              <select name="captionLanguage" defaultValue={String(brand.captionLanguage ?? '')} className={INPUT}>
                <option value="">Default</option>
                <option value="roman-urdu-english">Roman Urdu and English</option>
                <option value="english">English</option>
                <option value="urdu">Urdu</option>
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            What it sells
            <textarea name="about" rows={3} defaultValue={String(brand.about ?? '')} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            Brand guide: voice, facts and prices the captions may use
            <textarea name="guide" rows={10} defaultValue={brand.voice?.guide ?? ''} className={INPUT} />
          </label>
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            Reel voice (an Azure voice name such as ur-PK-UzmaNeural, empty for no voice)
            <input name="reelVoice" maxLength={60} defaultValue={brand.voice?.reel_voice ?? ''} className={INPUT} />
          </label>
          <label className="flex min-h-11 items-center gap-2 font-body text-sm text-dark">
            <input type="checkbox" name="learn" defaultChecked={brand.voice?.learn !== false} className="h-5 w-5" />
            Learn from my rejections, edits and results
          </label>
          <label className="flex min-h-11 items-center gap-2 font-body text-sm text-dark">
            <input type="checkbox" name="newEngine" defaultChecked={brand.voice?.engine === 'v2'} className="h-5 w-5" />
            Draft daily posts with the new engine (you still approve every post)
          </label>
          <div className="flex flex-wrap gap-3">
            <button disabled={busy} className={`${BUTTON} bg-primary text-white`}>Save changes</button>
            <button
              type="button"
              disabled={busy}
              onClick={() => run(`/api/brands/${brand.id}`, 'PATCH', { publishingPaused: !brand.publishingPaused }, 'Saved.')}
              className={`${BUTTON} bg-dark/10 text-dark`}
            >
              {brand.publishingPaused ? 'Resume publishing' : 'Pause publishing'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                run(`/api/brands/${brand.id}`, 'PATCH', { status: brand.status === 'archived' ? 'active' : 'archived' }, 'Saved.')
              }
              className={`${BUTTON} bg-dark/10 text-dark`}
            >
              {brand.status === 'archived' ? 'Restore brand' : 'Archive brand'}
            </button>
          </div>
        </form>
      )}

      <section className="flex flex-col gap-4 rounded-lg border border-line bg-light p-6">
        <h2 className="font-heading text-xl text-dark">Connected accounts</h2>
        {accounts.length === 0 ? (
          <p className="font-body text-sm text-muted">No accounts connected yet. Drafts are still made, nothing is published.</p>
        ) : (
          <ul className="font-body text-sm text-dark">
            {accounts.map((a) => (
              <li key={a.id}>
                {a.platform}: {a.displayName || a.externalAccountId || 'connected'}
                {a.expiresAt ? `, expires ${new Date(a.expiresAt).toLocaleDateString()}` : ''}
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={connect} className="grid gap-4 sm:grid-cols-2">
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            Platform
            <select name="platform" className={INPUT}>
              {PLATFORMS.map((p) => (
                <option key={p} value={p}>{p}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            Page or account ID
            <input name="external_id" className={INPUT} />
          </label>
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            Access token
            <input name="access_token" type="password" required autoComplete="off" className={INPUT} />
          </label>
          <label className="flex flex-col gap-1 font-body text-sm text-dark">
            Token expiry date, if it has one
            <input name="expires_at" type="date" className={INPUT} />
          </label>
          <div>
            <button disabled={busy} className={`${BUTTON} bg-primary text-white`}>Connect account</button>
          </div>
        </form>
      </section>

      {brand && <Sample brand={brand} />}
      <AgentKeys key={current} />

      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1 font-body text-sm text-dark">
          New brand name
          <input name="name" required maxLength={80} className={INPUT} />
        </label>
        <button disabled={busy} className={`${BUTTON} bg-primary text-white`}>Add brand</button>
      </form>
    </div>
  );
}
