import type { Page } from 'puppeteer';

export type Measured = {
  overflow: string[];
  overlaps: string[];
  missingText: string[];
  placeholders: string[];
  smallestText: number | null;
  lowestContrast: number | null;
  lowContrast: string[];
  hidden: { subject: number; face: number; shown: number; backed: boolean } | null;
  failures: string[];
};

export function measurePage(page: Page, intended?: string[], protect?: object | null): Promise<Measured | null>;
export function protectPhoto(page: Page, props: Record<string, unknown>): Promise<void>;
export function intendedText(props: Record<string, unknown>): string[];
