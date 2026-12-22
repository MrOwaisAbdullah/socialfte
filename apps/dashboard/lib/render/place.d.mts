import type { Measured } from './measure.mjs';

export function search(
  templateId: string,
  props: Record<string, unknown>,
  load: (candidate: Record<string, unknown>) => Promise<Measured | null>,
): Promise<Measured | null>;
