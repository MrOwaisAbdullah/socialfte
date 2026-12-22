// A fact is something the owner states is true. Drafts may only use prices,
// offers, dates and results that are written down here and confirmed.

export const FACT_KINDS = [
  'price', 'offer', 'feature', 'credential', 'result', 'testimonial', 'listing', 'event', 'contact',
] as const;

export type NewFact = {
  kind: (typeof FACT_KINDS)[number];
  subject: string | null;
  statement: string;
  validFrom: Date | null;
  validUntil: Date | null;
  consentRef: string | null;
};

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() && value.trim().length <= max ? value.trim() : null;
}

/** A date input gives the day only. "Valid until" includes the whole of it. */
function day(value: unknown, end: boolean): Date | null | undefined {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T${end ? '23:59:59' : '00:00:00'}Z`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function parseFact(body: unknown): { fact: NewFact } | { error: string } {
  const input = (body ?? {}) as Record<string, unknown>;
  const kind = FACT_KINDS.find((k) => k === input.kind);
  if (!kind) return { error: 'Choose what kind of fact this is.' };
  const statement = text(input.statement, 500);
  if (!statement) return { error: 'Write the fact in one or two sentences.' };

  const validFrom = day(input.validFrom, false);
  const validUntil = day(input.validUntil, true);
  if (validFrom === undefined || validUntil === undefined) return { error: 'That date is not valid.' };
  if (validFrom && validUntil && validUntil < validFrom) return { error: 'It ends before it starts.' };

  const consentRef = text(input.consentRef, 200);
  if ((kind === 'testimonial' || kind === 'result') && !consentRef) {
    return { error: 'Say where the permission to use this is recorded.' };
  }
  return { fact: { kind, statement, subject: text(input.subject, 120), validFrom, validUntil, consentRef } };
}
