// Requests from the dashboard's own screens. Each names the brand its page was
// opened for, so a second tab on another brand cannot redirect an upload or edit.
let pageBrand = '';

export const setPageBrand = (id: string) => {
  pageBrand = id;
};

export type Reply<T> = { ok: true; data: T } | { ok: false; error: string };

export async function api<T = unknown>(
  path: string, options: { method?: string; body?: unknown; brandId?: string } = {},
): Promise<Reply<T>> {
  const { method = 'GET', body, brandId = pageBrand } = options;
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  try {
    const res = await fetch(path, {
      method,
      headers: {
        ...(brandId ? { 'x-brand-id': brandId } : {}),
        ...(body !== undefined && !form ? { 'Content-Type': 'application/json' } : {}),
      },
      // A decision made just before the tab closes still arrives.
      keepalive: method !== 'GET' && !form,
      body: body === undefined ? undefined : form ? (body as FormData) : JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (res.ok) return { ok: true, data: data as T };
    if (res.status === 401) return { ok: false, error: 'You are signed out. Reload the page and sign in.' };
    return { ok: false, error: data?.error ?? data?.detail ?? 'That did not work. Try again.' };
  } catch {
    return { ok: false, error: 'Could not reach the server. Check your connection and try again.' };
  }
}
