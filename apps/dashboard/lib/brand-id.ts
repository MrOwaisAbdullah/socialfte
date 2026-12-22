// The brand this installation ran before it could hold several.
// Mirrors db/models.py FIRST_BRAND and db/migrations/001_brands.sql.
export const FIRST_BRAND = '00000000-0000-0000-0000-000000000001';

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
}
