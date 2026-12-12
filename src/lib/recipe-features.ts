import 'server-only';
import { Prisma } from '@/generated/prisma/client';
import { db } from './db';
import { recipes, type RecipeRow } from './recipes';

export class RecipeFeatureError extends Error {}
export type ComponentLink = { recipeId: string; componentId: string; position: number };
export type ComponentNode = { recipe: RecipeRow; children: ComponentNode[] };

// All graph writers serialize on this restaurant row. Concurrent edits cannot create an indirect loop.
export async function lockRecipeGraph(tx: Prisma.TransactionClient, restaurantId: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM "Restaurant" WHERE id=${restaurantId} FOR UPDATE`);
}
export async function componentLinks(restaurantId: string) {
  return db().$queryRaw<ComponentLink[]>(Prisma.sql`SELECT "recipeId","componentId",position FROM "RecipeComponent" WHERE "restaurantId"=${restaurantId} ORDER BY position,"componentId"`);
}
export async function replaceComponents(tx: Prisma.TransactionClient, restaurantId: string, recipeId: string, componentIds: string[]) {
  if (new Set(componentIds).size !== componentIds.length) throw new RecipeFeatureError('Each component recipe can only be added once.');
  if (componentIds.includes(recipeId)) throw new RecipeFeatureError('A recipe cannot link to itself.');
  if (componentIds.length) {
    const owned = await tx.$queryRaw<{id: string}[]>(Prisma.sql`SELECT id FROM "Recipe" WHERE "restaurantId"=${restaurantId} AND id IN (${Prisma.join(componentIds)}) AND ("archivedAt" IS NULL OR EXISTS(SELECT 1 FROM "RecipeComponent" c WHERE c."restaurantId"=${restaurantId} AND c."recipeId"=${recipeId} AND c."componentId"="Recipe".id))`);
    if (owned.length !== componentIds.length) throw new RecipeFeatureError('Choose active component recipes from your restaurant. Existing archived links can be retained.');
  }
  const edges = await tx.$queryRaw<ComponentLink[]>(Prisma.sql`SELECT "recipeId","componentId",position FROM "RecipeComponent" WHERE "restaurantId"=${restaurantId} AND "recipeId"<>${recipeId}`);
  const graph = new Map<string, string[]>();
  for (const edge of edges) graph.set(edge.recipeId, [...(graph.get(edge.recipeId) ?? []), edge.componentId]);
  const pending = [...componentIds], seen = new Set<string>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === recipeId) throw new RecipeFeatureError('These components create a circular recipe link. Remove the link that leads back to this recipe.');
    if (seen.has(id)) continue;
    seen.add(id); pending.push(...(graph.get(id) ?? []));
  }
  await tx.$executeRaw(Prisma.sql`DELETE FROM "RecipeComponent" WHERE "restaurantId"=${restaurantId} AND "recipeId"=${recipeId}`);
  for (const [position, componentId] of componentIds.entries()) {
    await tx.$executeRaw(Prisma.sql`INSERT INTO "RecipeComponent"("restaurantId","recipeId","componentId",position) VALUES(${restaurantId},${recipeId},${componentId},${position})`);
  }
}
export async function recipeComponents(restaurantId: string, recipeId: string, includeHidden = false): Promise<ComponentNode[]> {
  // Authorize each node before including its name, ingredients, method or allergens in the result.
  const allowed = new Map((await recipes(restaurantId, includeHidden,undefined,'all')).map(r => [r.id, r]));
  if (!allowed.has(recipeId)) return [];
  const edges = await componentLinks(restaurantId);
  const graph = new Map<string, string[]>();
  for (const edge of edges) {
    if (allowed.has(edge.recipeId) && allowed.has(edge.componentId)) graph.set(edge.recipeId, [...(graph.get(edge.recipeId) ?? []), edge.componentId]);
  }
  function children(id: string, ancestors: Set<string>): ComponentNode[] {
    return (graph.get(id) ?? []).filter(child => !ancestors.has(child)).map(child => ({ recipe: allowed.get(child)!, children: children(child, new Set([...ancestors, child])) }));
  }
  return children(recipeId, new Set([recipeId]));
}
