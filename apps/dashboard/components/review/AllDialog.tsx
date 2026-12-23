'use client';

import { useEffect, useState } from 'react';
import { useShell } from '@/components/shell/Shell';
import { Bar } from '@/components/Skeleton';
import { Button, Dialog, Field, INPUT, Problem } from '@/components/ui';
import { api } from '@/lib/api';
import type { Left, Summary } from '@/lib/bulk';
import { filterQuery, filterWords, NO_FILTER, type Filter } from '@/components/review/Filters';
import { platformName } from '@/lib/platforms';
import { REJECT_REASONS } from '@/lib/reasons';
import { when } from '@/lib/when';

export type AllAction = 'approve' | 'spread' | 'back' | 'reject' | 'delete';
type Counts = { seenAt: string; total: number; tests: number; live: number; platforms: string[]; approve?: Summary; approveClaims?: Summary; /** Scheduled posts that can still be moved. */ scheduled?: number; spread?: Summary };
const NAMES: Record<AllAction, string> = { approve: 'Approve all', spread: 'Spread out', back: 'Back to review', reject: 'Reject all', delete: 'Delete all' };
const LEFT: Record<Left, (n: number) => string> = {
  test: (n) => `${n} ${n === 1 ? 'is a test' : 'are tests'}`,
  picture: (n) => `${n} ${n === 1 ? 'has' : 'have'} no picture yet`,
  role: (n) => `${n} ${n === 1 ? 'needs' : 'need'} a named expert to approve`,
  claims: (n) => `${n} ${n === 1 ? 'makes' : 'make'} a claim that none of your facts back`,
  news: (n) => `${n} would be old news by then`,
};
const posts = (n: number) => `${n} ${n === 1 ? 'post' : 'posts'}`;

/** One decision for every post in a tab. It says what will happen before anything does. */
export default function AllDialog({ states, filter = NO_FILTER, where, actions, onClose, onDone }: {
  states: string[]; filter?: Filter; /** Where these posts are, in words. */ where: string; actions: AllAction[]; onClose: () => void; onDone: () => Promise<unknown>;
}) {
  const { brand, toast } = useShell();
  const [action, setAction] = useState<AllAction | null>(actions.length === 1 ? actions[0] : null);
  const [counts, setCounts] = useState<Counts | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [claimsToo, setClaimsToo] = useState(false);
  const [reason, setReason] = useState('not_now');
  const scope = `states=${states.join()}&${filterQuery(filter)}`;

  useEffect(() => {
    api<Counts>(`/api/review/all?${scope}`, { brandId: brand.id }).then((reply) => (reply.ok ? setCounts(reply.data) : setError(reply.error)));
  }, [scope, brand.id]);

  const plan = claimsToo ? counts?.approveClaims : counts?.approve;
  const affected = !counts || !action ? 0 : action === 'approve' ? plan?.count ?? 0 : action === 'spread' ? counts.spread?.spread ?? 0 : action === 'back' ? counts.scheduled ?? 0 : action === 'reject' ? counts.scheduled ?? counts.total - counts.tests : counts.total;
  const unconnected = (counts?.platforms ?? []).filter((id) => !brand.accounts.some((a) => a.platform === id));
  const left = plan ? (Object.keys(plan.left) as Left[]).filter((key) => plan.left[key]).map((key) => LEFT[key](plan.left[key])) : [];

  async function confirm() {
    setBusy(true);
    setError('');
    const send = (body: Record<string, unknown>) => api<{ count: number; ids?: string[] }>('/api/review/all', { method: 'POST', brandId: brand.id, body: { brandId: brand.id, ...body } });
    const reply = await send({ action, states, ...filter, seenAt: counts!.seenAt, claimsToo, reasonCode: reason });
    if (!reply.ok) {
      setBusy(false);
      return setError(reply.error);
    }
    const { count, ids } = reply.data;
    toast({
      text: `${posts(count)} ${{ approve: 'approved', spread: 'moved to other times', back: 'taken back to review', reject: 'rejected', delete: 'deleted' }[action!]}.`,
      action: action === 'approve' && count ? { label: 'Undo', run: async () => {
        const undone = await send({ action: 'undo', ids });
        toast(undone.ok ? { text: `${posts(undone.data.count)} taken back. They are waiting for review again.` } : { text: undone.error, bad: true });
        await onDone();
      } } : undefined,
    });
    onClose();
    await onDone();
  }

  return (
    <Dialog title={actions.length === 1 ? `${NAMES[actions[0]]} ${where}${filterWords(filter)}` : `Decide for all posts ${where}${filterWords(filter)}`} onClose={onClose}>
      {!counts && !error && <div role="status" className="flex flex-col gap-3"><span className="sr-only">Counting the posts</span><Bar className="h-4 w-2/3" /><Bar className="h-4 w-1/2" /></div>}
      {counts && counts.total === 0 && <p className="text-sm">There are no posts here any more.</p>}
      {counts && counts.total > 0 && (
        <div className="flex flex-col gap-4 text-sm leading-relaxed">
          {actions.length > 1 && (
            <div role="group" aria-label="What to do" className={`grid gap-2 ${actions.length > 3 ? 'grid-cols-2' : 'grid-cols-3'}`}>
              {actions.map((one) => (
                <button key={one} type="button" aria-pressed={action === one} onClick={() => { setAction(one); setError(''); }}
                  className={`min-h-11 rounded-md border px-2 font-medium ${action === one ? 'border-primary bg-primary text-white' : 'border-dark/25 bg-white hover:border-dark/50'}`}>{NAMES[one]}</button>
              ))}
            </div>
          )}
          {!action && <p className="text-muted">{posts(counts.total)} of {brand.name}. Nothing happens until you confirm on the next step.</p>}
          {action === 'approve' && plan && (
            <>
              {plan.count === 0 && <p>None of these can be approved together.</p>}
              {plan.planned > 0 && <p>{posts(plan.planned)} {plan.planned === 1 ? 'keeps its' : 'keep their'} planned time.</p>}
              {plan.spread > 0 && <p>{posts(plan.spread)} {plan.spread === 1 ? 'goes' : 'go'} out in the next free places, within each platform’s daily limit.</p>}
              {plan.last && <p className="font-semibold">The last one goes out {when(plan.last, brand.timezone)}.</p>}
              {left.length > 0 && <div><p>These stay in review:</p><ul className="ml-5 list-disc">{left.map((line) => <li key={line}>{line}</li>)}</ul></div>}
              {(counts.approve?.left.claims ?? 0) > 0 && (
                <label className="flex min-h-11 items-start gap-3 rounded-md bg-warn-soft px-3 py-2.5 text-warn">
                  <input type="checkbox" checked={claimsToo} onChange={(e) => setClaimsToo(e.target.checked)} className="mt-1 h-5 w-5 shrink-0" />
                  Approve the {counts.approve!.left.claims} with unbacked claims too. A wrong price or promise would be published.
                </label>
              )}
              {unconnected.length > 0 && <p className="rounded-md bg-warn-soft px-3 py-2 text-warn">{unconnected.map(platformName).join(' and ')} {unconnected.length === 1 ? 'is' : 'are'} not connected in Brand settings, so those posts may fail to go out.</p>}
            </>
          )}
          {action === 'spread' && counts.spread && (
            <>
              {counts.spread.planned > 0 && <p>{posts(counts.spread.planned)} {counts.spread.planned === 1 ? 'keeps its' : 'keep their'} time.</p>}
              <p>{counts.spread.spread ? `${posts(counts.spread.spread)} ${counts.spread.spread === 1 ? 'moves' : 'move'} to the next free places, within each platform’s daily limit.` : 'They already fit within each platform’s daily limit, so none has to move.'}</p>
              {counts.spread.last && <p className="font-semibold">The last one goes out {when(counts.spread.last, brand.timezone)}.</p>}
              {counts.spread.left.news > 0 && <p>{posts(counts.spread.left.news)} would be old news later, so {counts.spread.left.news === 1 ? 'it stays' : 'they stay'} where {counts.spread.left.news === 1 ? 'it is' : 'they are'}.</p>}
            </>
          )}
          {action === 'back' && <p>{posts(affected)} of {brand.name} {affected === 1 ? 'waits' : 'wait'} for review again. {affected === 1 ? 'It does' : 'They do'} not go out unless you approve {affected === 1 ? 'it' : 'them'} again.</p>}
          {action === 'reject' && (
            <>
              <p>{posts(affected)} of {brand.name} will be rejected and never go out.{counts.tests > 0 && ` ${posts(counts.tests)} ${counts.tests === 1 ? 'is a test and stays' : 'are tests and stay'}.`}</p>
              <Field label="Why" hint="The next drafts learn from this. Not now teaches them nothing.">
                <select value={reason} onChange={(e) => setReason(e.target.value)} className={INPUT}>
                  {Object.entries(REJECT_REASONS).map(([code, label]) => <option key={code} value={code}>{label}</option>)}
                </select>
              </Field>
            </>
          )}
          {action === 'delete' && (
            <p>{posts(affected)} of {brand.name} will be deleted, with every version of {affected === 1 ? 'it' : 'them'}. This cannot be undone.{counts.live > 0 && ` ${counts.live === 1 ? 'One is' : `${counts.live} are`} already live: ${counts.live === 1 ? 'it stays' : 'they stay'} on the platform, but the results here are deleted too.`}</p>
          )}
        </div>
      )}
      {error && <Problem>{error}</Problem>}
      <div className="flex flex-wrap justify-end gap-2">
        <Button kind="plain" onClick={onClose}>{counts?.total === 0 ? 'Close' : 'Cancel'}</Button>
        {action && affected > 0 && <Button kind={action === 'approve' || action === 'spread' ? 'good' : action === 'back' ? undefined : 'danger'} busy={busy} onClick={confirm}>{{ approve: 'Approve', spread: 'Move', back: 'Take back', reject: 'Reject', delete: 'Delete' }[action]} {posts(affected)}</Button>}
      </div>
    </Dialog>
  );
}
