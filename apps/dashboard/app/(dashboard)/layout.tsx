import { Suspense } from 'react';
import { cookies } from 'next/headers';
import { FrameSkeleton } from '@/components/Skeleton';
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

async function Loaded({ children }: { children: React.ReactNode }) {
  return <Shell initial={await brandData()}>{children}</Shell>;
}

// The frame is sent at once and the brands follow, so a slow database is never a blank page.
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<FrameSkeleton />}><Loaded>{children}</Loaded></Suspense>;
}
