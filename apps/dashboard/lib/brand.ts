// Which brand a request is about. A screen names it in the x-brand-id header
// (lib/api.ts). The cookie remembers the choice for the next page opened.
import { eq } from 'drizzle-orm';
import { cookies, headers } from 'next/headers';
import { db } from '@/lib/db/client';
import { brands } from '@/lib/db/schema';
import { FIRST_BRAND, isUuid } from '@/lib/brand-id';

export const BRAND_COOKIE = 'socialfte_brand';

export async function currentBrand() {
  const find = async (id: string) => (await db.select().from(brands).where(eq(brands.id, id)).limit(1))[0];
  const named = (await headers()).get('x-brand-id');
  if (named) {
    // No falling back: acting on another brand than the one named is the worst outcome.
    const brand = isUuid(named) ? await find(named) : undefined;
    if (!brand) throw new Error('That brand does not exist.');
    return brand;
  }
  const chosen = (await cookies()).get(BRAND_COOKIE)?.value;
  const brand = (isUuid(chosen) && (await find(chosen))) || (await find(FIRST_BRAND));
  if (!brand) throw new Error('No brand found. Has the worker run its migrations?');
  return brand;
}

export async function currentBrandId(): Promise<string> {
  return (await currentBrand()).id;
}
