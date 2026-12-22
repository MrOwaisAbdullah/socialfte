import Link from 'next/link';
import { asc, ne } from 'drizzle-orm';
import { cookies } from 'next/headers';
import BrandSwitcher from '@/components/brands/BrandSwitcher';
import { currentBrand } from '@/lib/brand';
import { db } from '@/lib/db/client';
import { brands } from '@/lib/db/schema';
import { SESSION_COOKIE, verifySessionToken } from '@/lib/session';

// All content screens available in the dashboard.
const NAV_LINKS = [
  { href: '/', label: 'Home' },
  { href: '/concepts', label: 'Concepts' },
  { href: '/posts', label: 'Posts' },
  { href: '/assets', label: 'Assets' },
  { href: '/facts', label: 'Facts' },
  { href: '/calendar', label: 'Calendar' },
  { href: '/performance', label: 'Performance' },
  { href: '/jobs', label: 'Jobs' },
  { href: '/brands', label: 'Brands' },
  { href: '/settings', label: 'Settings' },
];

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
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-6 py-4">
          <span className="font-heading text-2xl text-primary">SocialFTE</span>
          <nav aria-label="Main" className="flex flex-wrap items-center gap-x-5 gap-y-2">
            {NAV_LINKS.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="font-body text-sm text-dark hover:text-primary hover:underline"
              >
                {link.label}
              </Link>
            ))}
          </nav>
          {choices && <BrandSwitcher {...choices} />}
        </div>
      </header>
      <main id="main" className="mx-auto max-w-6xl px-6 py-8">
        {children}
      </main>
    </>
  );
}
