import { describe, expect, it } from 'vitest';
import { formatSigningDate, readSignature, signaturePointLimit } from '../src/lib/allergen-chart/signature';

describe('Head Chef signatures', () => {
  it('accepts bounded handwritten strokes and rejects blank, malformed and oversized ink', () => {
    const signature = [[[12, 12], [80, 60]], [[30, 45]]];
    expect(readSignature(signature)).toEqual(signature);
    expect(readSignature([])).toBeNull();
    expect(readSignature([[[12, 12], [12, 12]]])).toBeNull();
    expect(readSignature([[[0, 0], [1000, 40]]])).toBeNull();
    expect(readSignature('<svg onload="alert(1)" />')).toBeNull();
    expect(readSignature([Array.from({ length: signaturePointLimit + 1 }, () => [40, 40])])).toBeNull();
  });

  it('uses the London calendar date across the UTC midnight boundary in summer', () => {
    expect(formatSigningDate('2026-07-31T23:30:00.000Z')).toBe('01/08/2026');
    expect(formatSigningDate('2026-01-31T23:30:00.000Z')).toBe('31/01/2026');
  });
});
