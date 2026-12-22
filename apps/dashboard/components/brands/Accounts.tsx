'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { PlatformChoice } from '@/components/brands/fields';
import { useShell } from '@/components/shell/Shell';
import { Button, Dialog, Field, INPUT, Panel, Tag } from '@/components/ui';
import { api } from '@/lib/api';
import { PLATFORMS } from '@/lib/platforms';
import { day } from '@/lib/when';

type Account = { id: string; platform: string; externalAccountId: string; displayName: string | null; expiresAt: string | null };

/** Which platforms posts are made for, and the accounts they go out from. */
export default function Accounts({ brandId, chosen, onSave }: { brandId: string; chosen: string[]; onSave: (platforms: string[]) => Promise<boolean> }) {
  const { reload, toast } = useShell();
  const [platforms, setPlatforms] = useState(chosen);
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [connecting, setConnecting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    const reply = await api<Account[]>(`/api/brands/${brandId}/accounts`);
    if (reply.ok) setAccounts(reply.data);
  }, [brandId]);
  useEffect(() => {
    load();
  }, [load]);

  async function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = { platform: connecting, ...Object.fromEntries(new FormData(event.currentTarget).entries()) };
    setBusy(true);
    setError('');
    const reply = await api(`/api/brands/${brandId}/accounts`, { method: 'POST', body });
    setBusy(false);
    if (!reply.ok) return setError(reply.error);
    toast({ text: 'Account connected.' });
    setConnecting(null);
    await Promise.all([load(), reload()]);
  }

  const changed = platforms.length !== chosen.length || platforms.some((p) => !chosen.includes(p));
  const platform = PLATFORMS.find((p) => p.id === connecting);
  return (
    <Panel id="accounts" title="Platforms and accounts" intro="Drafts are made for the platforms you choose. To publish, each one also needs a connected account.">
      <div className="flex flex-col gap-5">
        <PlatformChoice value={platforms} onChange={setPlatforms} />
        {changed && (
          <div className="flex flex-wrap items-center gap-3">
            <Button busy={busy} disabled={platforms.length === 0} onClick={async () => { setBusy(true); await onSave(platforms); setBusy(false); }}>Save platforms</Button>
            {platforms.length === 0 && <span className="text-sm text-bad">Choose at least one.</span>}
          </div>
        )}
        <ul className="flex flex-col divide-y divide-line border-y border-line">
          {PLATFORMS.filter((p) => platforms.includes(p.id) || accounts.some((a) => a.platform === p.id)).map((p) => {
            const account = accounts.find((a) => a.platform === p.id);
            const over = account?.expiresAt && new Date(account.expiresAt) < new Date();
            return (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <span className="flex flex-col gap-0.5">
                  <span className="flex items-center gap-2 font-semibold">{p.name} {account ? <Tag tone={over ? 'bad' : 'ok'}>{over ? 'Sign-in ran out' : 'Connected'}</Tag> : <Tag>Not connected</Tag>}</span>
                  <span className="text-muted">{account ? `${account.displayName || account.externalAccountId || 'Account'}${account.expiresAt ? `, valid until ${day(account.expiresAt)}` : ''}` : 'Posts for it cannot go out yet.'}</span>
                </span>
                <Button kind="plain" onClick={() => { setError(''); setConnecting(p.id); }}>{account ? 'Renew' : 'Connect'}</Button>
              </li>
            );
          })}
        </ul>
      </div>
      {platform && (
        <Dialog title={`Connect ${platform.name}`} onClose={() => setConnecting(null)}>
          <form onSubmit={connect} className="flex flex-col gap-4">
            <p className="text-sm leading-relaxed text-muted">{platform.help}</p>
            {platform.needsId && <Field label={platform.id === 'facebook' ? 'Page ID' : 'Instagram user ID'}><input name="external_id" required inputMode="numeric" autoComplete="off" className={INPUT} /></Field>}
            <Field label="Access token" hint="Stored encrypted. Nobody can read it back here."><input name="access_token" type="password" required autoComplete="off" className={INPUT} /></Field>
            <Field label="Runs out on (optional)" hint="You get a warning a week before"><input name="expires_at" type="date" className={INPUT} /></Field>
            {error && <p role="alert" className="text-sm text-bad">{error}</p>}
            <Button type="submit" busy={busy}>Connect {platform.name}</Button>
          </form>
        </Dialog>
      )}
    </Panel>
  );
}
