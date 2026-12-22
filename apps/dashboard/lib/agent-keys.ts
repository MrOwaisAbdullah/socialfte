// Keys for AI agents. They may read results, propose briefs and write drafts for
// the brands on the key. No scope approves or publishes, on purpose.
import { createHash, randomBytes } from 'node:crypto';

export const AGENT_SCOPES = ['results:read', 'briefs:write', 'drafts:write'] as const;
export type AgentScope = (typeof AGENT_SCOPES)[number];

export function hashKey(key: string): string {
  return createHash('sha256').update(key).digest('hex');
}

export function newKey(): { key: string; hash: string } {
  const key = `sfk_${randomBytes(32).toString('base64url')}`;
  return { key, hash: hashKey(key) };
}

type KeyRow = { brandIds: string[]; scopes: string[]; revokedAt: Date | null };

export function allows(row: KeyRow, brandId: string, scope: AgentScope): boolean {
  return !row.revokedAt && row.scopes.includes(scope) && row.brandIds.includes(brandId);
}
