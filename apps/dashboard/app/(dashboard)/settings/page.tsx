import { redirect } from 'next/navigation';

// The platforms moved into Brand settings. Old links still work.
export default function SettingsPage() {
  redirect('/brand#accounts');
}
