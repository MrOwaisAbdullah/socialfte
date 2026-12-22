import { redirect } from 'next/navigation';

// The old setup wizard edited only the first brand. Old links still work.
export default function SetupPage() {
  redirect('/');
}
