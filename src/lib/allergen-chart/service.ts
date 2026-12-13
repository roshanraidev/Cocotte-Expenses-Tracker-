import 'server-only';
import { db } from '@/lib/db';
import type { Prisma } from '@/generated/prisma/client';
import { changedCells, columns, documentSchema, emptyCell, uncertainCount, type ChartDocument } from './document';
import november from './november-reference.json';

const include = {
  categories: { orderBy: { position: 'asc' }, include: {
    dishes: { orderBy: { position: 'asc' }, include: { cells: true } },
  } },
} satisfies Prisma.AllergenChartVersionInclude;

type VersionRow = Prisma.AllergenChartVersionGetPayload<{ include: typeof include }>;
type Actor = { id: string; restaurantId: string; name: string };

function view(row: VersionRow | null) {
  if (!row) return null;
  const document: ChartDocument = {
    chartDate: row.chartDate,
    categories: row.categories.map(category => ({ id: category.id, name: category.name,
      dishes: category.dishes.map(dish => ({ id: dish.id, name: dish.name, archived: dish.archived,
        underlined: dish.underlined, cells: columns.map((_, column) => {
          const value = dish.cells.find(cell => cell.column === column);
          return value ? { value: value.value, removable: value.removable, uncertain: value.uncertain } : emptyCell;
        }),
      })),
    })),
  };
  return { revision: row.revision, document, publishedAt: row.publishedAt?.toISOString() ?? null, verifierName: row.verifierName };
}

function latest(tx: Prisma.TransactionClient, restaurantId: string, published = false) {
  return tx.allergenChartVersion.findFirst({
    where: { restaurantId, ...(published && { publishedAt: { not: null } }) },
    orderBy: { revision: 'desc' }, include,
  });
}

export async function publishedChart(restaurantId: string) {
  return view(await latest(db(), restaurantId, true));
}

export async function workingChart(restaurantId: string) {
  return view(await latest(db(), restaurantId));
}

export async function chartHistory(restaurantId: string) {
  return db().allergenChartVersion.findMany({
    where: { restaurantId }, orderBy: { revision: 'desc' }, include: { changes: { orderBy: [{ dishName: 'asc' }, { column: 'asc' }] } },
  });
}

export class ChartError extends Error {}

async function write(actor: Actor, expected: number, operation: 'import' | 'save' | 'publish', input?: unknown) {
  return db().$transaction(async tx => {
    const lock = `allergen-chart:${actor.restaurantId}`;
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
    const current = view(await latest(tx, actor.restaurantId));
    if ((current?.revision ?? 0) !== expected) throw new ChartError('The chart changed in another window. Reopen the draft before continuing.');
    if (operation === 'import' && current) throw new ChartError('This chart already has a draft.');
    if (operation === 'publish' && (!current || current.publishedAt)) throw new ChartError('Save a draft before publishing.');
    const parsed = documentSchema.safeParse(operation === 'import' ? november : operation === 'publish' ? current?.document : input);
    if (!parsed.success) throw new ChartError('The chart contains invalid or incomplete fields. Review the dish names, values and date.');
    const document = parsed.data;
    const published = operation === 'publish';
    if (published && (!document.chartDate || uncertainCount(document))) {
      throw new ChartError('Enter the chart date and review all flagged cells before publishing.');
    }
    if (published && !document.categories.some(category => category.dishes.some(dish => !dish.archived))) {
      throw new ChartError('Keep at least one active dish in the published chart.');
    }
    const comparison = published ? view(await latest(tx, actor.restaurantId, true)) : current;
    const changes = changedCells(comparison?.document ?? null, document, published);
    const { id, revision } = await tx.allergenChartVersion.create({
      data: { restaurantId: actor.restaurantId, revision: expected + 1, chartDate: document.chartDate,
        editorId: actor.id, editorName: actor.name,
        ...(published && { publishedAt: new Date(), verifierId: actor.id, verifierName: actor.name }) },
      select: { id: true, revision: true },
    });
    await tx.allergenChartCategory.createMany({ data: document.categories.map((category, position) => ({
      versionId: id, id: category.id, name: category.name, position,
    })) });
    const dishes = document.categories.flatMap(category => category.dishes.map(({ cells, ...dish }, position) =>
      ({ cells, row: { ...dish, versionId: id, categoryId: category.id, position } })));
    if (dishes.length) await tx.allergenChartDish.createMany({ data: dishes.map(dish => dish.row) });
    const cells = dishes.flatMap(({ row, cells }) => cells.flatMap((cell, column) =>
      cell.value || cell.removable || cell.uncertain ? [{ ...cell, versionId: id, dishId: row.id, column }] : []));
    if (cells.length) await tx.allergenChartCell.createMany({ data: cells });
    if (changes.length) await tx.allergenChartChange.createMany({ data: changes.map(change => ({ ...change, versionId: id })) });
    return revision;
  }, { timeout: 20_000 });
}

export const importReference = (actor: Actor) => write(actor, 0, 'import');
export const saveChart = (actor: Actor, revision: number, document: unknown) => write(actor, revision, 'save', document);
export const publishChart = (actor: Actor, revision: number) => write(actor, revision, 'publish');
