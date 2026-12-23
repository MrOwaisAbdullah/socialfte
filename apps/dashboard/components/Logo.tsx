import { MAKER, PRODUCT } from '@/lib/product';

/** An approved post, with the next one behind it. The same drawing as app/icon.svg. */
export function LogoMark({ size = 40 }: { size?: number }) {
  return (
    <svg aria-hidden width={size} height={size} viewBox="0 0 64 64" className="shrink-0">
      <rect width="64" height="64" rx="14" fill="#0D1B26" />
      <path fill="#0EA5E9" d="M29.5 7H48a7 7 0 0 1 7 7v23a7 7 0 0 1-7 7h-1.5V24.5a9.5 9.5 0 0 0-9.5-9.5H22.5V14a7 7 0 0 1 7-7z" />
      <path fill="#fff" d="M16 19.5h20a6.5 6.5 0 0 1 6.5 6.5v25a6.5 6.5 0 0 1-6.5 6.5H16A6.5 6.5 0 0 1 9.5 51V26a6.5 6.5 0 0 1 6.5-6.5z" />
      <path d="M18 39l6 6 10.5-12.5" fill="none" stroke="#0D1B26" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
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
