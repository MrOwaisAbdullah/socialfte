'use client';

type Option = { id: string; name: string };

export default function BrandSwitcher({ current, options }: { current: string; options: Option[] }) {
  async function choose(id: string) {
    const res = await fetch('/api/brands/select', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    // Screens fetch their own data, so a full reload is what refreshes them all.
    if (res.ok) window.location.reload();
  }

  return (
    <label className="flex items-center gap-2 font-body text-sm text-muted">
      Brand
      <select
        value={current}
        onChange={(e) => choose(e.target.value)}
        className="min-h-11 rounded-md border border-dark/20 bg-white px-3 py-2 text-dark"
      >
        {options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
    </label>
  );
}
