import { z } from 'zod';

export const columns = ['Peanuts', 'Gluten', 'Nuts', 'Mollusc', 'Sesame', 'Crustaceans', 'Fish',
  'Eggs', 'Soy', 'Milk', 'Celery', 'Mustard', 'Sulphite', 'Lupin'] as const;

// Dimensions and RGB fills measured from the supplied landscape PDF.
export const referenceWidths = [143.06, 42.96, 50.19, 42.96, 42.96, 42.96, 51.5, 42.96,
  42.96, 42.96, 42.99, 42.96, 42.96, 42.96, 42.98];
export const chartColors = { cream: '#fff2cc', yellow: '#ffc000', orange: '#ed7d31' };
export const crossContamination = 'Cocotte is a fresh food kitchen and risk of cross contamination may be present.';

const control = /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u;
const id = z.string().regex(/^[a-zA-Z0-9-]{1,80}$/);
const label = z.string().trim().min(1).max(120).refine(value => !control.test(value));
const cell = z.object({
  value: z.string().trim().max(30).refine(value => !control.test(value)),
  removable: z.boolean(),
  uncertain: z.boolean(),
  confirmedAbsent: z.literal(true).optional(),
}).refine(cell => !cell.confirmedAbsent || (!cell.value && !cell.removable && !cell.uncertain));
const dishInfo = z.object({ id, name: label, archived: z.boolean(), underlined: z.boolean() });
const dish = dishInfo.extend({ cells: z.array(cell).length(columns.length) });
const chartDate = z.union([z.literal(''), z.iso.date()]);
const structureSchema = z.array(z.object({ id, name: label, dishes: z.array(dishInfo).max(160) })).min(1).max(24);
export const draftPatchSchema = z.object({
  chartDate: chartDate.optional(),
  structure: structureSchema.optional(),
  cells: z.array(z.object({ dishId: id, column: z.number().int().min(0).max(13), cell })).max(5600),
});
export const documentSchema = z.object({
  chartDate,
  categories: z.array(z.object({ id, name: label, dishes: z.array(dish).max(160) })).min(1).max(24),
}).refine(document => {
  const categoryIds = document.categories.map(category => category.id);
  const dishIds = document.categories.flatMap(category => category.dishes.map(row => row.id));
  return new Set(categoryIds).size === categoryIds.length && new Set(dishIds).size === dishIds.length && dishIds.length <= 400;
}, 'Each dish and category needs its own ID. A chart can have up to 400 dishes.');

export type ChartDocument = z.infer<typeof documentSchema>;
export type ChartCell = z.infer<typeof cell>;
export type ChartDish = z.infer<typeof dish>;
export const emptyCell: ChartCell = { value: '', removable: false, uncertain: false };

export function changedCells(before: ChartDocument | null, after: ChartDocument, published = false) {
  const flatten = (document: ChartDocument | null) => new Map(document?.categories
    .flatMap(category => category.dishes)
    .filter(row => !published || !row.archived).map(row => [row.id, row]));
  const old = flatten(before), updated = flatten(after);
  return [...new Set([...old.keys(), ...updated.keys()])].flatMap(dishId => {
    const previous = old.get(dishId), next = updated.get(dishId);
    return columns.flatMap((_, column) => {
      const a = previous?.cells[column] ?? emptyCell, b = next?.cells[column] ?? emptyCell;
      if (a.value === b.value && a.removable === b.removable && a.uncertain === b.uncertain && a.confirmedAbsent === b.confirmedAbsent) return [];
      return [{ dishId, dishName: (next ?? previous)!.name, column,
        previousValue: a.value, newValue: b.value, previousRemovable: a.removable, newRemovable: b.removable,
        previousUncertain: a.uncertain, newUncertain: b.uncertain, previousConfirmedAbsent: !!a.confirmedAbsent, newConfirmedAbsent: !!b.confirmedAbsent }];
    });
  });
}

export function needsReview(cell: ChartCell) {
  return cell.uncertain || (!cell.value && !cell.confirmedAbsent);
}

export function verifyCell(cell: ChartCell): ChartCell {
  if (!needsReview(cell) || (!cell.value && cell.removable)) return cell;
  return cell.value ? { ...cell, uncertain: false } : { ...cell, uncertain: false, confirmedAbsent: true };
}

export function cellDescription(cell: ChartCell) {
  return cell.value || (cell.confirmedAbsent ? 'No identified allergen' : 'Unknown');
}

export function uncertainCount(document: ChartDocument) {
  return document.categories.flatMap(category => category.dishes)
    .filter(row => !row.archived).reduce((total, row) => total + row.cells.filter(needsReview).length, 0);
}

export function formatChartDate(date: string) {
  return date ? date.split('-').reverse().join('/') : '';
}


export type DraftPatch = z.infer<typeof draftPatchSchema>;

function structure(document: ChartDocument) {
  return document.categories.map(category => ({
    id: category.id, name: category.name,
    dishes: category.dishes.map(dish => ({ id: dish.id, name: dish.name, archived: dish.archived, underlined: dish.underlined })),
  }));
}

export function makeDraftPatch(before: ChartDocument, after: ChartDocument): DraftPatch {
  const oldRows = new Map(before.categories.flatMap(category => category.dishes).map(row => [row.id, row]));
  const nextStructure = structure(after);
  return {
    ...(before.chartDate !== after.chartDate && { chartDate: after.chartDate }),
    ...(JSON.stringify(structure(before)) !== JSON.stringify(nextStructure) && { structure: nextStructure }),
    cells: after.categories.flatMap(category => category.dishes.flatMap(row => row.cells.flatMap((value, column) => {
      const old = oldRows.get(row.id)?.cells[column] ?? emptyCell;
      return old.value === value.value && old.removable === value.removable && old.uncertain === value.uncertain && old.confirmedAbsent === value.confirmedAbsent
        ? [] : [{ dishId: row.id, column, cell: value }];
    }))),
  };
}

export function applyDraftPatch(document: ChartDocument, patch: DraftPatch): ChartDocument {
  const prior = new Map(document.categories.flatMap(category => category.dishes).map(row => [row.id, row.cells]));
  const edits = new Map<string, Map<number, ChartCell>>();
  for (const change of patch.cells) {
    const fields = edits.get(change.dishId) ?? new Map<number, ChartCell>();
    if (fields.has(change.column)) throw new Error('Duplicate cell change.');
    fields.set(change.column, change.cell);
    edits.set(change.dishId, fields);
  }
  const categories = (patch.structure ?? document.categories).map(category => ({
    ...category, dishes: category.dishes.map(row => {
      const changes = edits.get(row.id);
      edits.delete(row.id);
      const existing = prior.get(row.id);
      return { ...row, cells: changes || !existing ? columns.map((_, index) => changes?.get(index) ?? existing?.[index] ?? emptyCell) : existing };
    }),
  }));
  if (edits.size) throw new Error('Cell change references an unavailable dish.');
  return { chartDate: patch.chartDate ?? document.chartDate, categories };
}
