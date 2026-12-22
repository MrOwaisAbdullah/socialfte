// What a brand still needs before it runs well. Home shows these in order, and the
// brand list shows how far each brand is.
export type SetupState = {
  name: string | null; vertical: string | null; about: string | null; primaryColor: string | null;
  photos: number; facts: number; accounts: unknown[]; scheduled: number; published: number;
};
export type Step = { key: string; title: string; why: string; action: string; href: string; done: boolean };

export const PHOTOS_NEEDED = 5;

export function setupSteps(b: SetupState): Step[] {
  return [
    { key: 'business', title: 'Describe the business', why: 'What it sells decides the topics and the wording.',
      action: 'Describe it', href: '/brand#business', done: Boolean(b.name && b.vertical && b.about) },
    { key: 'look', title: 'Set its colours and logo', why: 'Every picture is made in them.',
      action: 'Set the look', href: '/brand#look', done: Boolean(b.primaryColor) },
    { key: 'photos', title: `Add at least ${PHOTOS_NEEDED} photos`, why: `Posts are built around your own photos. ${b.photos} so far.`,
      action: 'Add photos', href: '/assets', done: b.photos >= PHOTOS_NEEDED },
    { key: 'facts', title: 'Write down prices and offers', why: 'Posts may only state what you wrote here.',
      action: 'Add a fact', href: '/facts', done: b.facts > 0 },
    { key: 'accounts', title: 'Connect a social account', why: 'Drafts work without one. Publishing does not.',
      action: 'Connect', href: '/brand#accounts', done: b.accounts.length > 0 },
    { key: 'approve', title: 'Approve your first post', why: 'Nothing goes out until you say so.',
      action: 'Go to review', href: '/review', done: b.scheduled + b.published > 0 },
  ];
}
