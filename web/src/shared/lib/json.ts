// Saved settings: JSON text checked against a zod schema. Missing, corrupt
// or wrong-shaped text gives `fallback`; fields use z.catch for their own
// defaults, so one bad field does not throw the others away.

import * as z from 'zod/mini';

export function parseJsonOr<T>(schema: z.ZodMiniType<T>, text: string | null, fallback: T): T {
  let v: unknown = null;
  try {
    v = text ? JSON.parse(text) : null;
  } catch {
    // corrupt -> fallback
  }
  const r = schema.safeParse(v);
  return r.success ? r.data : fallback;
}

/** One of `values`, else `fallback`. */
export const oneOf = <T extends string>(values: readonly T[], fallback: T) =>
  z.catch(z.enum(values as [T, ...T[]]), fallback);
