import Link from 'next/link';
import { asc, ne } from 'drizzle-orm';
import { cookies } from 'next/headers';
import Nav from '@/components/Nav';
import BrandSwitcher from '@/components/brands/BrandSwitcher';
import { currentBrand } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { brands } from '@/lib/db/schema';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

// The sign-in page shares this layout, so no brand is read without a session.
async function brandChoices() {
  if (!verifySessionToken((await cookies()).get(SESSION_COOKIE)?.value)) return null;
  try {
    const current = await currentBrand();
    const open = await db.select().from(brands).where(ne(brands.status, 'archived')).orderBy(asc(brands.createdAt));
    const listed = open.some((b) => b.id === current.id) ? open : [current, ...open];
    return { current: current.id, options: listed.map((b) => ({ id: b.id, name: b.name || b.slug })) };
  } catch {
    return null; // the database is not ready yet, the screens say so themselves
  }
}

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const choices = await brandChoices();
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-2 focus:text-light"
      >
        Skip to main content
      </a>
      <header className="border-b border-dark/10 bg-light">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6">
          <Link href="/" className="font-heading text-2xl text-primary">SocialFTE</Link>
          <Nav />
          {choices && <BrandSwitcher {...choices} />}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-4 pb-28 pt-6 md:px-6 md:py-8">
        {children}
      </main>
    </>
  );
}
