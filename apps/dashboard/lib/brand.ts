// Which brand the operator is looking at. A cookie remembers the choice for the
// dashboard's own screens. Every query still names the brand it wants.
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { db } from '@/lib/db/client';
import { brands } from '@/lib/db/schema';
import { FIRST_BRAND, isUuid } from '@/lib/brand-id';

export const BRAND_COOKIE = 'socialfte_brand';

export async function currentBrand() {
  const chosen = (await cookies()).get(BRAND_COOKIE)?.value;
  const find = async (id: string) => (await db.select().from(brands).where(eq(brands.id, id)).limit(1))[0];
  const brand = (isUuid(chosen) && (await find(chosen))) || (await find(FIRST_BRAND));
  if (!brand) throw new Error('No brand found. Has the worker run its migrations?');
  return brand;
}

export async function currentBrandId(): Promise<string> {
  return (await currentBrand()).id;
}
