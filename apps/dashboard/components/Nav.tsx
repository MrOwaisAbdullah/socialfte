'use client';

// Five places (FR-042). A bar along the bottom on phones, links in the header
// otherwise, with the current place marked and its pages listed below.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { CalendarDays, ChartColumn, CircleCheck, Images, Settings } from 'lucide-react';

const PLACES = [
  { label: 'Review', Icon: CircleCheck, pages: [['/review', 'Queue'], ['/posts', 'All posts'], ['/concepts', 'Concepts']] },
  { label: 'Plan', Icon: CalendarDays, pages: [['/calendar', 'Calendar']] },
  { label: 'Library', Icon: Images, pages: [['/assets', 'Media'], ['/facts', 'Facts'], ['/sources', 'Sources']] },
  { label: 'Results', Icon: ChartColumn, pages: [['/performance', 'Performance']] },
  { label: 'Setup', Icon: Settings, pages: [['/brands', 'Brand'], ['/settings', 'Settings'], ['/jobs', 'Jobs']] },
] as const;

export default function Nav() {
  const path = usePathname();
  const here = (href: string) => path === href || path.startsWith(`${href}/`);
  const current = PLACES.find((place) => place.pages.some(([href]) => here(href)));
  return (
    <>
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-t border-dark/10 bg-light pb-[env(safe-area-inset-bottom)] md:static md:border-0 md:pb-0">
        <ul className="flex justify-around gap-1 md:justify-start">
          {PLACES.map((place) => {
            const active = place === current;
            return (
              <li key={place.label} className="flex-1 md:flex-none">
                <Link href={place.pages[0][0]} aria-current={active ? 'true' : undefined}
                  className={`flex min-h-14 flex-col items-center justify-center gap-0.5 px-3 font-body text-xs md:min-h-11 md:flex-row md:gap-2 md:rounded-md md:text-sm ${
                    active ? 'font-semibold text-primary md:bg-primary/10' : 'text-dark hover:text-primary'}`}>
                  <place.Icon aria-hidden size={20} />
                  {place.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      {current && current.pages.length > 1 && (
        <nav aria-label={current.label} className="order-last w-full">
          <ul className="flex gap-4">
            {current.pages.map(([href, label]) => (
              <li key={href}>
                <Link href={href} aria-current={here(href) ? 'page' : undefined}
                  className={`inline-flex min-h-11 items-center font-body text-sm ${here(href) ? 'border-b-2 border-primary text-primary' : 'text-muted hover:text-dark'}`}>
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}
