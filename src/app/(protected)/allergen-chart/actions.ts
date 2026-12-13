'use server';

import { revalidatePath } from 'next/cache';
import { requirePermission } from '@/lib/auth';
import { ChartError, importReference, publishChart, saveChartPatch } from '@/lib/allergen-chart/service';

export async function changeAllergenChart(operation: 'import' | 'save' | 'publish', revision: number, document?: unknown, confirmed?: boolean) {
  const actor = await requirePermission('allergens.edit');
  if (!Number.isSafeInteger(revision) || revision < 0) return { error: 'Invalid chart revision.' };
  try {
    let next: number;
    switch (operation) {
      case 'import': next = await importReference(actor); break;
      case 'save': {
        const started = performance.now();
        next = await saveChartPatch(actor, revision, document);
        console.info('Allergen draft save', { durationMs: Math.round(performance.now() - started) });
        return { revision: next, error: '' };
      }
      case 'publish':
        if (confirmed !== true) return { error: 'Confirm the review before publishing.' };
        next = await publishChart(actor, revision);
        break;
      default: return { error: 'Unknown chart action.' };
    }
    revalidatePath('/allergen-chart');
    return { revision: next, error: '' };
  } catch (error) {
    if (error instanceof ChartError) return { error: error.message };
    console.error('Allergen chart write failed', error instanceof Error ? error.name : 'unknown');
    return { error: 'The chart could not be saved. Reopen it to check the latest version before retrying.' };
  }
}
