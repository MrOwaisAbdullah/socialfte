import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { SESSION_COOKIE, makeSessionToken, verifyPassword } from '@/lib/session';

async function login(formData: FormData) {
  'use server';
  const password = String(formData.get('password') ?? '');
  if (!verifyPassword(password)) {
    redirect('/login?error=1');
  }
  (await cookies()).set(SESSION_COOKIE, makeSessionToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 30, // 30 days — single operator, long-lived session
  });
  redirect('/');
}

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  const brandName = process.env.BRAND_NAME || 'SocialFTE';
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 pb-24">
      <h1 className="text-3xl font-semibold tracking-tight text-dark">{brandName}</h1>
      <p className="mt-2 text-sm text-muted">Enter your access code to see drafts, the calendar and your brands.</p>
      <form action={login} className="mt-8 flex flex-col gap-4">
        <label htmlFor="password" className="text-sm font-medium text-dark">Access code</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required autoFocus
          aria-describedby={error ? 'login-error' : undefined}
          className="-mt-2 min-h-11 rounded-md border border-dark/30 bg-white px-3 text-base text-dark" />
        {error && <p id="login-error" role="alert" className="text-sm text-bad">That code is not right. Check it and try again.</p>}
        <button type="submit" className="min-h-11 rounded-md bg-primary px-4 text-sm font-semibold text-white hover:bg-primary/90">Sign in</button>
      </form>
    </main>
  );
}
