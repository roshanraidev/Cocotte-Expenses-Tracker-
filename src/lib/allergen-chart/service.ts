import 'server-only';
import { db } from '@/lib/db';
import type { Prisma } from '@/generated/prisma/client';
import { applyDraftPatch, changedCells, columns, documentSchema, draftPatchSchema, emptyCell, makeDraftPatch, uncertainCount, type ChartDocument } from './document';
import { readSignature, type Signature } from './signature';
import november from './november-reference.json';

const include = {
  categories: { orderBy: { position: 'asc' }, include: {
    dishes: { orderBy: { position: 'asc' }, include: { cells: true } },
  } },
} satisfies Prisma.AllergenChartVersionInclude;

type VersionRow = Prisma.AllergenChartVersionGetPayload<{ include: typeof include }>;
type Actor = { id: string; restaurantId: string; name: string; role?: string };

function view(row: VersionRow | null) {
  if (!row) return null;
  const document: ChartDocument = {
    chartDate: row.chartDate,
    categories: row.categories.map(category => ({ id: category.id, name: category.name,
      dishes: category.dishes.map(dish => ({ id: dish.id, name: dish.name, archived: dish.archived,
        underlined: dish.underlined, cells: columns.map((_, column) => {
          const value = dish.cells.find(cell => cell.column === column);
          return value ? { value: value.value, removable: value.removable, uncertain: value.uncertain, ...(value.confirmedAbsent && { confirmedAbsent: true as const }) } : emptyCell;
        }),
      })),
    })),
  };
  return { revision: row.revision, document, publishedAt: row.publishedAt?.toISOString() ?? null, verifierName: row.verifierName, signature: readSignature(row.signature) };
}

async function latest(tx: Prisma.TransactionClient, restaurantId: string, published = false) {
  const row = await tx.allergenChartVersion.findFirst({
    where: { restaurantId, ...(published && { publishedAt: { not: null } }) },
    orderBy: { revision: 'desc' }, include,
  });
  if (!row || row.baseRevision === null) return view(row);
  const chain = await tx.$queryRaw<{ id: string; draftPatch: unknown }[]>`
    WITH RECURSIVE versions AS (
      SELECT id, revision, "baseRevision", "draftPatch"
      FROM "AllergenChartVersion" WHERE "restaurantId" = ${restaurantId} AND revision = ${row.revision}
      UNION ALL
      SELECT parent.id, parent.revision, parent."baseRevision", parent."draftPatch"
      FROM "AllergenChartVersion" parent JOIN versions child ON parent.revision = child."baseRevision"
      WHERE parent."restaurantId" = ${restaurantId}
    )
    SELECT id, "draftPatch" FROM versions ORDER BY revision
  `;
  const base = await tx.allergenChartVersion.findUniqueOrThrow({ where: { id: chain[0].id }, include });
  const document = chain.slice(1).reduce((chart, revision) => applyDraftPatch(chart, draftPatchSchema.parse(revision.draftPatch)), view(base)!.document);
  return { ...view(row)!, document };
}

export async function publishedChart(restaurantId: string) {
  return latest(db(), restaurantId, true);
}

export async function publishedChartRevision(restaurantId: string) {
  const row = await db().allergenChartVersion.findFirst({
    where: { restaurantId, publishedAt: { not: null } },
    orderBy: { revision: 'desc' }, select: { revision: true },
  });
  return row?.revision ?? null;
}

export async function workingChart(restaurantId: string) {
  return latest(db(), restaurantId);
}

export async function chartHistory(restaurantId: string) {
  return db().allergenChartVersion.findMany({
    where: { restaurantId }, orderBy: { revision: 'desc' }, include: { changes: { orderBy: [{ dishName: 'asc' }, { column: 'asc' }] } },
  });
}

export class ChartError extends Error {}
export class ChartConflict extends ChartError {}

async function write(actor: Actor, expected: number, operation: 'import' | 'save' | 'patch' | 'publish', input?: unknown) {
  return db().$transaction(async tx => {
    const lock = `allergen-chart:${actor.restaurantId}`;
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${lock}, 0))`;
    const current = await latest(tx, actor.restaurantId);
    if ((current?.revision ?? 0) !== expected) throw new ChartConflict('The chart changed in another window. Reopen the draft before continuing.');
    if (operation === 'import' && current) throw new ChartError('This chart already has a draft.');
    if (operation === 'publish' && (!current || current.publishedAt)) throw new ChartError('Save a draft before publishing.');
    let submitted = operation === 'import' ? november : operation === 'publish' ? current?.document : input;
    if (operation === 'patch') {
      const patch = draftPatchSchema.safeParse(input);
      if (!patch.success || !current) throw new ChartError('The changes could not be applied to this draft.');
      try {
        submitted = applyDraftPatch(current.document, patch.data);
      } catch {
        throw new ChartError('The changes could not be applied to this draft.');
      }
    }
    const parsed = documentSchema.safeParse(submitted);
    if (!parsed.success) throw new ChartError('The chart contains invalid or incomplete fields. Review the dish names, values and date.');
    const document = parsed.data;
    const published = operation === 'publish';
    const signature = published ? readSignature(input) : null;
    if (published && !signature) throw new ChartError('Draw or select a handwritten signature before publishing.');
    if (published && !document.chartDate) throw new ChartError('Set the chart date before publishing.');
    if ((operation === 'save' || operation === 'patch') && actor.role !== 'SUPER_USER' &&
        changedCells(current?.document ?? null, document).some(change => !change.previousConfirmedAbsent && change.newConfirmedAbsent)) {
      throw new ChartError('Only a Super User can confirm that no allergen was identified.');
    }
    const unreviewed = published ? uncertainCount(document) : 0;
    if (unreviewed) throw new ChartError(`Review ${unreviewed} flagged cells before publishing.`);
    if (published && !document.categories.some(category => category.dishes.some(dish => !dish.archived))) {
      throw new ChartError('Keep at least one active dish in the published chart.');
    }
    const comparison = published ? await latest(tx, actor.restaurantId, true) : current;
    const changes = changedCells(comparison?.document ?? null, document, published);
    const delta = current && (operation === 'save' || operation === 'patch') ? makeDraftPatch(current.document, document) : null;
    if (delta && !delta.cells.length && !delta.structure && delta.chartDate === undefined) return { revision: expected };
    const publishedAt = signature ? new Date() : null;
    const { id, revision } = await tx.allergenChartVersion.create({
      data: { restaurantId: actor.restaurantId, revision: expected + 1, chartDate: document.chartDate,
        editorId: actor.id, editorName: actor.name,
        ...(delta && { baseRevision: expected, draftPatch: delta }),
        ...(signature && { signature, publishedAt, verifierId: actor.id, verifierName: actor.name }) },
      select: { id: true, revision: true },
    });
    if (delta) {
      if (changes.length) await tx.allergenChartChange.createMany({ data: changes.map(change => ({ ...change, versionId: id })) });
      return { revision };
    }
    await tx.allergenChartCategory.createMany({ data: document.categories.map((category, position) => ({
      versionId: id, id: category.id, name: category.name, position,
    })) });
    const dishes = document.categories.flatMap(category => category.dishes.map(({ cells, ...dish }, position) =>
      ({ cells, row: { ...dish, versionId: id, categoryId: category.id, position } })));
    if (dishes.length) await tx.allergenChartDish.createMany({ data: dishes.map(dish => dish.row) });
    const cells = dishes.flatMap(({ row, cells }) => cells.flatMap((cell, column) =>
      cell.value || cell.removable || cell.uncertain || cell.confirmedAbsent ? [{ ...cell, versionId: id, dishId: row.id, column }] : []));
    if (cells.length) await tx.allergenChartCell.createMany({ data: cells });
    if (changes.length) await tx.allergenChartChange.createMany({ data: changes.map(change => ({ ...change, versionId: id })) });
    return {
      revision,
      publication: publishedAt ? { revision, document, publishedAt: publishedAt.toISOString(), verifierName: actor.name, signature } : undefined,
    };
  }, { timeout: 20_000 });
}

export const importReference = (actor: Actor) => write(actor, 0, 'import').then(result => result.revision);
export const saveChart = (actor: Actor, revision: number, document: unknown) => write(actor, revision, 'save', document).then(result => result.revision);
export const publishChart = (actor: Actor, revision: number, signature: unknown) => write(actor, revision, 'publish', signature);

export async function savedChefSignature(actor: Actor) {
  const { id: userId, restaurantId } = actor;
  const saved = await db().allergenChefSignature.findUnique({ where: { userId_restaurantId: { userId, restaurantId } } });
  return readSignature(saved?.strokes);
}

export async function storeChefSignature(actor: Actor, strokes: Signature | null) {
  const { id: userId, restaurantId } = actor;
  if (!strokes) {
    await db().allergenChefSignature.deleteMany({ where: { userId, restaurantId } });
    return;
  }
  await db().allergenChefSignature.upsert({
    where: { userId_restaurantId: { userId, restaurantId } },
    create: { userId, restaurantId, strokes }, update: { strokes },
  });
}

export const saveChartPatch = (actor: Actor, revision: number, patch: unknown) => write(actor, revision, 'patch', patch).then(result => result.revision);
