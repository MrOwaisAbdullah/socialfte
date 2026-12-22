import type { Page } from 'puppeteer';

export type Measured = {
  overflow: string[];
  overlaps: string[];
  missingText: string[];
  placeholders: string[];
  smallestText: number | null;
  lowestContrast: number | null;
  lowContrast: string[];
  failures: string[];
};

export function measurePage(page: Page, intended?: string[]): Promise<Measured | null>;
export function intendedText(props: Record<string, unknown>): string[];
