import { cookies } from 'next/headers';
import Shell from '@/components/shell/Shell';
import { currentBrandId } from '@/lib/brand';
import { brandOverviews } from '@/lib/overview';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

export const dynamic = 'force-dynamic';

async function brandData() {
  if (!verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value)) return null;
  try {
    const [current, brands] = await Promise.all([currentBrandId(), brandOverviews()]);
    return { current, brands };
  } catch {
    return null; // the shell asks again and says what is wrong
  }
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Shell initial={await brandData()}>{children}</Shell>;
}
