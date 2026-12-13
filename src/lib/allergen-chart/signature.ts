import { z } from 'zod';

export const signatureWidth = 320;
export const signatureHeight = 104;
export const signaturePointLimit = 2048;
export const signatureStrokeLimit = 64;

const point = z.tuple([z.number().int().min(0).max(signatureWidth), z.number().int().min(0).max(signatureHeight)]);
export const signatureSchema = z.array(z.array(point).min(1).max(signaturePointLimit)).min(1).max(signatureStrokeLimit)
  .refine(strokes => strokes.reduce((count, stroke) => count + stroke.length, 0) <= signaturePointLimit)
  .refine(strokes => strokes.some(stroke => stroke.some(([x, y]) => Math.hypot(x - stroke[0][0], y - stroke[0][1]) >= 4)));

export type Signature = z.infer<typeof signatureSchema>;
export type ChartVerification = { name: string; publishedAt: string; signature: Signature | null };

export function readSignature(value: unknown): Signature | null {
  const result = signatureSchema.safeParse(value);
  return result.success ? result.data : null;
}

const signingDateFormat = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/London',
});

export function formatSigningDate(instant: string | Date) {
  return signingDateFormat.format(new Date(instant));
}
