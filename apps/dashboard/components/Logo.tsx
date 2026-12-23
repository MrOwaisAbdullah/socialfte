import { useId } from 'react';
import { MAKER, PRODUCT } from '@/lib/product';

/** A picture post and a text post that lock into an S, with the Octively spark. app/icon.svg is the same without the small details, for the browser tab. */
export function LogoMark({ size = 40 }: { size?: number }) {
  const id = useId(); // two logos on one page must not share their colours by name
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 64 64" className="shrink-0">
      <defs>
        <linearGradient id={`${id}a`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#0EA5E9" /><stop offset="1" stopColor="#075985" /></linearGradient>
        <linearGradient id={`${id}b`} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#E0F2FE" /><stop offset="1" stopColor="#7DD3FC" /></linearGradient>
      </defs>
      <rect width="64" height="64" rx="14" fill={`url(#${id}a)`} />
      <path fill={`url(#${id}b)`} d="M36 9a15 15 0 0 0 12.5 14H28v7h-9a7 7 0 0 1-7-7v-7a7 7 0 0 1 7-7z" />
      <path fill="#fff" d="M12 55V37a4 4 0 0 1 4-4h15v-7h14a7 7 0 0 1 7 7v15a7 7 0 0 1-7 7zM49 3L51.47 10.03L58.5 12.5L51.47 14.97L49 22L46.53 14.97L39.5 12.5L46.53 10.03Z" />
      <path fill="#0369A1" d="M18 21l6-6.5a1.4 1.4 0 0 1 2.1 0L32.5 21z" />
      <path d="M19 41h26M19 48h16" fill="none" stroke="#0369A1" strokeWidth="3.6" strokeLinecap="round" />
    </svg>
  );
}

/** The mark with the name beside it, in the colour of the text around it. */
export default function Logo({ large = false }: { large?: boolean }) {
  return (
    <span className={`inline-flex items-center ${large ? 'gap-3.5' : 'gap-2.5'}`}>
      <LogoMark size={large ? 56 : 30} />
      <span className="leading-tight">
        <span className={`block font-semibold ${large ? 'text-2xl tracking-tight' : 'text-sm'}`}>{PRODUCT}</span>
        <span className={`block ${large ? 'text-sm' : 'text-xs'}`}>by {MAKER}</span>
      </span>
    </span>
  );
}
