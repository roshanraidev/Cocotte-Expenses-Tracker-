'use server';

import { revalidatePath } from 'next/cache';
import { requirePermission } from '@/lib/auth';
import { ChartConflict, ChartError, importReference, publishChart, saveChartPatch, storeChefSignature } from '@/lib/allergen-chart/service';

import { readSignature } from '@/lib/allergen-chart/signature';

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
      case 'publish': {
        if (actor.role !== 'SUPER_USER') return { error: 'Only a Super User can sign and publish this chart.' };
        if (confirmed !== true) return { error: 'Explicitly confirm verification and signing before publishing.' };
        const result = await publishChart(actor, revision, document);
        revalidatePath('/allergen-chart');
        return { ...result, error: '' };
      }
      default: return { error: 'Unknown chart action.' };
    }
    revalidatePath('/allergen-chart');
    return { revision: next, error: '' };
  } catch (error) {
    if (error instanceof ChartConflict) return { error: error.message, conflict: true };
    if (error instanceof ChartError) return { error: error.message };
    console.error('Allergen chart write failed', error instanceof Error ? error.name : 'unknown');
    return { error: 'The chart could not be saved. Reopen it to check the latest version before retrying.' };
  }
}

export async function updateChefSignature(input: unknown) {
  const actor = await requirePermission('allergens.edit');
  if (actor.role !== 'SUPER_USER') return { error: 'Only a Super User can manage a signature.' };
  const strokes = readSignature(input);
  if (input !== null && !strokes) return { error: 'Draw a handwritten signature before saving it.' };
  try {
    await storeChefSignature(actor, strokes);
    return { error: '' };
  } catch (error) {
    console.error('Chef signature update failed', error instanceof Error ? error.name : 'unknown');
    return { error: 'The saved signature could not be updated. Try again.' };
  }
}
