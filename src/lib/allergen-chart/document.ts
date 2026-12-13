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
});
const dish = z.object({ id, name: label, archived: z.boolean(), underlined: z.boolean(), cells: z.array(cell).length(columns.length) });
export const documentSchema = z.object({
  chartDate: z.union([z.literal(''), z.iso.date()]),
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
      if (a.value === b.value && a.removable === b.removable && a.uncertain === b.uncertain) return [];
      return [{ dishId, dishName: (next ?? previous)!.name, column,
        previousValue: a.value, newValue: b.value, previousRemovable: a.removable, newRemovable: b.removable,
        previousUncertain: a.uncertain, newUncertain: b.uncertain }];
    });
  });
}

export function uncertainCount(document: ChartDocument) {
  return document.categories.flatMap(category => category.dishes)
    .filter(row => !row.archived).reduce((total, row) => total + row.cells.filter(cell => cell.uncertain).length, 0);
}

export function formatChartDate(date: string) {
  return date ? date.split('-').reverse().join('/') : '';
}
