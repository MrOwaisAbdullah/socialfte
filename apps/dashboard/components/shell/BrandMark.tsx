import { colorOf, inkOn } from '@/lib/when';

/** A brand's logo, or its first letter on its own colour. */
export default function BrandMark({ name, color, logo, size = 40 }: { name: string; color: string | null; logo: string | null; size?: number }) {
  const back = colorOf(color);
  if (logo) {
    return (
      <span aria-hidden className="flex shrink-0 items-center justify-center overflow-hidden rounded-md bg-white p-1" style={{ width: size, height: size }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logo} alt="" className="max-h-full max-w-full object-contain" />
      </span>
    );
  }
  return (
    <span aria-hidden className="flex shrink-0 items-center justify-center rounded-md font-semibold ring-1 ring-inset ring-white/40"
      style={{ width: size, height: size, background: back, color: inkOn(back), fontSize: size * 0.45 }}>
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
